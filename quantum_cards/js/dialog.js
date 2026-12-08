/*
 * dialog.js — generic modal (<dialog id="dlg">) with Cancel / OK buttons.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $ } = QE.utils;

    /*
     * open("Title", "<html body>", "OK label", onOk)
     * onOk may return false to keep the dialog open.
     */
    function open(title, body, okLabel, onOk) {
        const dialog = $("#dlg");
        dialog.innerHTML =
            `<h3>${title}</h3>${body}` +
            `<div class="bar dialog-actions">` +
            `<button id="dlg-cancel" type="button">Cancel</button>` +
            `<button id="dlg-ok" type="button" class="pri">${okLabel}</button>` +
            `</div>`;
        $("#dlg-cancel").onclick = () => dialog.close();
        $("#dlg-ok").onclick = () => {
            if (onOk() !== false) dialog.close();
        };
        dialog.showModal();
    }

    const isOpen = () => $("#dlg").open;

    QE.dialog = Object.freeze({ open, isOpen });
})();
