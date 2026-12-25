// Shared by WDT receipts and the legacy whole-order pallet filter.
window.setupDeliveryScanner = function (hasPallet, choosePallet, t) {
    'use strict';
    const scanError = document.getElementById('dlPalletError');
    const scan = document.getElementById('dlPalletScan');
    if (!scan) return;
    const code = document.getElementById('dlPalletCode');
    const dialog = document.getElementById('dlCamera');
    const camera = document.getElementById('dlCameraStart');
    const video = dialog.querySelector('video');
    const fail = message => {
        scanError.textContent = message;
        scanError.hidden = false;
    };
    function lookup(value) {
        // Compare WDT pallet IDs as strings, including numbers too large for JS.
        const id = value.trim();
        if (!/^[1-9][0-9]{0,63}$/.test(id) || !hasPallet(id)) {
            fail(t.unknown);
            code.focus();
            code.select();
            return;
        }
        choosePallet(id);
        code.value = '';
        // Keep the scanner field ready for the next USB/Bluetooth code.
        code.focus({preventScroll: true});
    }
    // USB/Bluetooth readers submit the code with Enter outside the receipt form.
    code.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            lookup(code.value);
        }
    });
    scan.addEventListener('submit', event => {
        event.preventDefault();
        lookup(code.value);
    });
    if (!window.KitchenCodeScanner || !dialog.showModal) {
        camera.hidden = true;
        return;
    }
    const scanner = window.KitchenCodeScanner.create({
        video, zxingSrc: video.dataset.zxing,
        onCode(value) {
            dialog.close();
            lookup(value);
        }
    });
    camera.addEventListener('click', async () => {
        scanError.hidden = true;
        dialog.showModal();
        try {
            await scanner.start();
        } catch {
            if (dialog.open) {
                dialog.close();
                fail(t.camera_error);
                code.focus();
                code.select();
            }
        }
    });
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => scanner.stop());
    window.addEventListener('pagehide', () => { if (dialog.open) dialog.close(); scanner.stop(); });
};
