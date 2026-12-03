/**
 * Lecture de codes par la caméra de la tablette.
 *
 *     const scanner = KitchenCodeScanner.create({
 *         video:    document.querySelector('video'),
 *         zxingSrc: ROOT + '/assets/vendors/zxing/zxing-library.min.js',
 *         onCode:   code => { … },            // la caméra est déjà coupée
 *     });
 *     await scanner.start();                  // rejette avec error.reason
 *     scanner.stop();
 *
 * Deux décodeurs, un seul parcours :
 * - le détecteur natif du navigateur (BarcodeDetector), présent sur Chrome
 *   Android, rapide et sans téléchargement ;
 * - sinon ZXing (Apache 2.0, public/assets/vendors/zxing), chargé seulement à
 *   l'ouverture du scanner, pour les tablettes qui n'ont pas le premier.
 *
 * Ce module lit un code, rien de plus : ce que le code désigne est décidé par
 * le serveur.
 *
 * error.reason : insecure (pas en https), unsupported (pas de caméra côté
 * navigateur), denied (accès refusé), no_camera, decoder (ZXing introuvable),
 * camera (autre échec, message d'origine dans error.message).
 */
(function () {
    'use strict';

    // Étiquettes QR, emballages (EAN/UPC), cartons (ITF-14, GS1-128 qui est
    // un Code 128), étiquettes internes (Code 39) et Data Matrix.
    const NATIVE_FORMATS = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'data_matrix'];
    const ZXING_FORMATS  = ['QR_CODE', 'EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'CODE_128', 'CODE_39', 'ITF', 'DATA_MATRIX'];
    // Côté le plus long de l'image analysée : assez pour un code-barres tenu à
    // 20 cm, assez léger pour qu'une tablette d'entrée de gamme suive.
    const MAX_SIDE = 1024;
    const INTERVAL_MS = 120;

    function fail(reason, message) {
        const error = new Error(message || reason);
        error.reason = reason;
        return error;
    }

    let zxingLoading = null;
    function loadZxing(src) {
        if (window.ZXing) return Promise.resolve(window.ZXing);
        if (!zxingLoading) {
            zxingLoading = new Promise(function (resolve, reject) {
                const script = document.createElement('script');
                script.src = src;
                script.async = true;
                script.onload = function () {
                    window.ZXing ? resolve(window.ZXing) : reject(fail('decoder'));
                };
                script.onerror = function () {
                    zxingLoading = null; // un réseau revenu doit pouvoir réessayer
                    reject(fail('decoder'));
                };
                document.head.appendChild(script);
            });
        }
        return zxingLoading;
    }

    async function nativeDecoder() {
        if (typeof window.BarcodeDetector !== 'function') return null;
        try {
            const supported = await window.BarcodeDetector.getSupportedFormats();
            const formats = NATIVE_FORMATS.filter(function (f) { return supported.includes(f); });
            // Certains Android exposent l'objet sans aucun format : ZXing prend le relais.
            if (!formats.length) return null;
            const detector = new window.BarcodeDetector({ formats: formats });
            return async function (canvas) {
                const found = await detector.detect(canvas);
                const hit = found.find(function (b) { return b.rawValue; });
                return hit ? hit.rawValue : null;
            };
        } catch (e) {
            return null;
        }
    }

    async function zxingDecoder(src) {
        const Z = await loadZxing(src);
        const hints = new Map();
        hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS.map(function (f) { return Z.BarcodeFormat[f]; }));
        hints.set(Z.DecodeHintType.TRY_HARDER, true);
        const reader = new Z.MultiFormatReader();
        reader.setHints(hints);
        return async function (canvas) {
            try {
                const source = new Z.HTMLCanvasElementLuminanceSource(canvas);
                return reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(source))).getText();
            } catch (e) {
                return null; // rien de lisible dans cette image : on essaie la suivante
            }
        };
    }

    function cameraError(err) {
        const name = err && err.name;
        if (name === 'NotAllowedError' || name === 'SecurityError') return fail('denied', err.message);
        if (name === 'NotFoundError' || name === 'OverconstrainedError') return fail('no_camera', err.message);
        return fail('camera', (err && err.message) || String(err));
    }

    function create(options) {
        const video = options.video;
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { willReadFrequently: true });
        let decode = null;
        let stream = null;
        let timer = null;
        let running = false;
        let session = 0;
        let devices = [];
        let deviceIndex = -1;

        function decoder() {
            if (decode) return Promise.resolve(decode);
            return nativeDecoder()
                .then(function (d) { return d || zxingDecoder(options.zxingSrc); })
                .then(function (d) { decode = d; return d; });
        }

        function openStream() {
            const device = devices[deviceIndex];
            const constraints = device
                ? { deviceId: { exact: device.deviceId } }
                : { facingMode: { ideal: 'environment' } };
            constraints.width = { ideal: 1280 };
            constraints.height = { ideal: 720 };
            return navigator.mediaDevices.getUserMedia({ audio: false, video: constraints });
        }

        function stopStream() {
            if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
            stream = null;
            video.srcObject = null;
        }

        function schedule(delay) {
            clearTimeout(timer);
            if (running) timer = setTimeout(tick, delay);
        }

        async function tick() {
            const mine = session;
            if (!running) return;
            if (video.readyState >= 2 && video.videoWidth > 0) {
                const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
                const w = Math.round(video.videoWidth * scale);
                const h = Math.round(video.videoHeight * scale);
                if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
                context.drawImage(video, 0, 0, w, h);
                let value = null;
                try { value = await decode(canvas); } catch (e) { value = null; }
                if (!running || mine !== session) return;
                value = typeof value === 'string' ? value.trim() : '';
                if (value) {
                    stop();
                    options.onCode(value);
                    return;
                }
            }
            schedule(INTERVAL_MS);
        }

        async function start() {
            stop();
            const mine = ++session;
            if (!window.isSecureContext) throw fail('insecure');
            if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') throw fail('unsupported');
            running = true;
            // Décodeur et caméra se préparent en même temps : sur une tablette
            // sans détecteur natif, ZXing se télécharge pendant que l'utilisateur
            // autorise la caméra.
            const ready = decoder();
            let opened;
            try {
                opened = await openStream();
            } catch (err) {
                if (mine === session) running = false;
                throw cameraError(err);
            }
            if (mine !== session) { opened.getTracks().forEach(function (t) { t.stop(); }); return; }
            stream = opened;
            try {
                await ready;
            } catch (err) {
                stop();
                throw err.reason ? err : fail('decoder', err.message);
            }
            if (mine !== session) return;
            video.srcObject = stream;
            video.setAttribute('playsinline', '');
            video.muted = true;
            try { await video.play(); } catch (e) { /* autoplay muet : la lecture suit */ }

            const track = stream.getVideoTracks()[0];
            try {
                const caps = track.getCapabilities ? track.getCapabilities() : null;
                if (caps && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
                    await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
                }
            } catch (e) { /* mise au point laissée à la caméra */ }

            // Les caméras ne sont nommées qu'une fois l'accès accordé.
            try {
                devices = (await navigator.mediaDevices.enumerateDevices()).filter(function (d) { return d.kind === 'videoinput'; });
            } catch (e) {
                devices = [];
            }
            if (deviceIndex < 0 || deviceIndex >= devices.length) {
                const current = track.getSettings ? track.getSettings().deviceId : null;
                deviceIndex = Math.max(0, devices.findIndex(function (d) { return d.deviceId === current; }));
            }
            if (mine === session) schedule(0);
        }

        function stop() {
            running = false;
            session++;
            clearTimeout(timer);
            stopStream();
        }

        async function switchCamera() {
            if (devices.length < 2) return;
            deviceIndex = (deviceIndex + 1) % devices.length;
            await start();
        }

        return {
            start: start,
            stop: stop,
            switchCamera: switchCamera,
            cameraCount: function () { return devices.length; },
        };
    }

    window.KitchenCodeScanner = { create: create };
})();
