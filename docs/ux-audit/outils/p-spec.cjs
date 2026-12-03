// Groupe p : écrit annot-p.json (états, étapes, repères). node p-spec.cjs
const fs = require('fs');
const TOP = ["eval", "document.querySelectorAll('#pd-dialog, #pd-modal-form, #pd-dialog-body').forEach(e=>e.scrollTop=0)"];
const CARRY = [["times", "#pd-wizard-next", 1], ["times", "[data-quantity-delta='-1']", 4], ["times", "#pd-wizard-next", 5]];
const S = {
  "pd-open": { pd: "opening", route: "/production-day", steps: [["times", "#pd-wizard-next", 10]], m: [] },
  "pd-night": { pd: "opening", only: "mobile", route: "/production-day", steps: [["times", "#pd-wizard-next", 6], ["times", "[data-quantity-delta='10']", 2], ["times", "[data-quantity-delta='1']", 4]], m: [] },
  "pd-shortages": { pd: "opening", route: "/production-day", steps: CARRY, m: [] },
  "pd-shortages-low": { pd: "opening", only: "mobile", route: "/production-day", steps: [...CARRY, ["click", "[data-waste-reason='damage']"], ["photo", "[data-waste-photo-input='gallery']"], ["scroll", ".pd-waste-photos"]], m: [] },
  "pd-stock": { pd: "open", route: "/production-day?view=stock", steps: [["wait", 800]], m: [] },
  "pd-retry": { pd: "open-error", only: "mobile", route: "/production-day?view=stock", steps: [["click", "[data-stock-product='4'] button"], ["times", "#pd-dialog-body [data-quantity-delta='5']", 1], ["click", "#pd-dialog-save", { wait: 1500 }]], m: [] },
  "pd-add-2": { pd: "open", route: "/production-day?view=stock", steps: [["click", "#pd-add-toggle"], ["click", "[data-add-category='10']"]], m: [] },
  "pd-add-3": { pd: "open", only: "mobile", route: "/production-day?view=stock", steps: [["click", "#pd-add-toggle"], ["click", "[data-add-category='10']"], ["click", "[data-add-product='1']"], ["times", "#pd-dialog-body [data-quantity-delta='10']", 1], ["times", "#pd-dialog-body [data-quantity-delta='1']", 1], TOP], m: [] },
  "pd-waste": { pd: "open", route: "/production-day?view=stock", steps: [["click", "[data-stock-product='6'] button"], ["click", "[data-adjust-mode='waste']"], TOP], m: [] },
  "pd-waste-low": { pd: "open", only: "mobile", route: "/production-day?view=stock", steps: [["click", "[data-stock-product='6'] button"], ["click", "[data-adjust-mode='waste']"], ["click", "[data-adjust-reason='damage']"], ["photo", "[data-waste-photo-input='gallery']"], ["scroll", ".pd-stock-reasons"]], m: [] },
  "pd-count-walk": { pd: "count", route: "/production-day", steps: [["text", "Compter les produits"], ["times", "#pd-dialog [data-quantity-delta='-1']", 1]], m: [] },
  "pd-count": { pd: "open", only: "mobile", route: "/production-day?view=stock", steps: [["click", "#pd-optional-stock-count"], ["click", "#pd-dialog .choices"], ["click", "#pd-dialog .choices__item--choice[data-value='21']"], ["times", "#pd-dialog [data-quantity-delta='-1']", 2]], m: [] },
  "pd-prepare": { pd: "open", route: "/production-day?view=prepare", steps: [], m: [] },
  "pd-batch": { pd: "open", only: "mobile", route: "/production-day?view=stock", steps: [["click", "#pd-preparation-batch"], ["click", "[data-add-category='10']"], ["click", "[data-add-product='3']"], ["times", "[data-batch-product='3'] [data-quantity-delta='10']", 1], ["times", "[data-batch-product='3'] [data-quantity-delta='1']", 2]], m: [] },
  "pd-closing": { pd: "open", route: "/production-day?view=closing", steps: [], m: [] },
  "pd-closing-walk": { pd: "walk", only: "mobile", route: "/production-day?view=closing", steps: [["click", "#pd-close-start"]], m: [] },
  "pd-closing-confirm": { pd: "open", route: "/production-day?view=closing", steps: [["text", "Clôturer la journée"]], m: [] },
  "pd-closing-final": { pd: "walk-done", only: "mobile", route: "/production-day?view=closing", steps: [["click", "#pd-close-start"]], m: [] },
  "pd-closed": { pd: "closed", route: "/production-day?view=closing", steps: [], m: [] },
  "pd-late": { pd: "late", only: "mobile", route: "/production-day", steps: [], m: [] },
};
const M = fs.existsSync('p-marks.json') ? JSON.parse(fs.readFileSync('p-marks.json', 'utf8')) : {};
for (const [id, m] of Object.entries(M)) if (S[id]) S[id].m = m;
fs.writeFileSync('annot-p.json', JSON.stringify(S, null, 1));
console.log(Object.keys(S).length, 'états');
