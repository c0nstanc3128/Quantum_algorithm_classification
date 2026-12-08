/*
 * utils.js — generic helpers shared by every module.
 * Creates the application namespace `window.QuantumEditor` (QE).
 */
(() => {
    const QE = (window.QuantumEditor = window.QuantumEditor || {});

    /* ---------- DOM ---------- */

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    /* ---------- Strings ---------- */

    const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
    const esc = (value) => String(value ?? "").replace(/[&<>"]/g, (c) => HTML_ESCAPES[c]);

    const slug = (text) =>
        text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "cards";

    const uid = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

    /* ---------- Objects ---------- */

    const clone = (value) => JSON.parse(JSON.stringify(value));

    /* Read a value through a dotted path, e.g. get(card, "speedup.proven"). */
    const get = (object, path) => path.split(".").reduce((acc, key) => acc?.[key], object);

    /* Write a value through a dotted path, creating intermediate objects. */
    function put(object, path, value) {
        const keys = path.split(".");
        const last = keys.pop();
        let target = object;
        keys.forEach((key) => {
            target = target[key] ??= {};
        });
        target[last] = value;
    }

    /* A field is "filled" when it is a non-empty list or a non-blank value other than "n/a". */
    const has = (value) =>
        Array.isArray(value)
            ? value.length > 0
            : value != null && String(value).trim() !== "" && value !== "n/a";

    /* ---------- Files ---------- */

    function download(text, filename, mime) {
        const blob = new Blob([text], { type: mime + ";charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    const readText = (file) =>
        new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsText(file);
        });

    /* ---------- Event delegation: <button data-action="name"> ---------- */

    const actionHandlers = new Map();

    const actions = Object.freeze({
        /* register({ "card-edit": (element, event) => { ... } }) */
        register(handlers) {
            Object.entries(handlers).forEach(([name, handler]) => actionHandlers.set(name, handler));
        },
        dispatch(event) {
            const element = event.target.closest("[data-action]");
            const handler = element && actionHandlers.get(element.dataset.action);
            if (handler) handler(element, event);
        }
    });

    QE.utils = Object.freeze({ $, $$, esc, slug, uid, clone, get, put, has, download, readText });
    QE.actions = actions;
})();
