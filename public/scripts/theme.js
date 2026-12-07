// Tema da interface: Claro, Escuro ou Automático (acompanha o tema do sistema operacional,
// por exemplo o modo escuro do Windows, inclusive quando ele muda com a página aberta).
// Carregado no <head> (script externo: a CSP bloqueia scripts inline) para aplicar o tema
// antes de a página aparecer. A escolha fica no cookie "theme" (lido também pelo servidor).
(function () {
    const root = document.documentElement;
    const THEMES = ["light", "dark", "auto"];
    const ONE_YEAR_S = 365 * 24 * 60 * 60;
    const systemDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

    function currentTheme() {
        const value = root.getAttribute("data-theme");
        return THEMES.includes(value) ? value : "auto";
    }

    // Esquema efetivo: o escolhido ou, no automático, o do sistema
    function applyScheme() {
        const theme = currentTheme();
        const dark = theme === "dark" || (theme === "auto" && systemDark && systemDark.matches);
        root.setAttribute("data-color-scheme", dark ? "dark" : "light");
    }

    // Marca a opção escolhida no menu do usuário e mostra, no Automático, o tema que o
    // navegador informa para o sistema (ajuda a entender por que ficou claro ou escuro)
    function syncControls() {
        const theme = currentTheme();
        document.querySelectorAll("[data-theme-choice]").forEach((button) => {
            const selected = button.getAttribute("data-theme-choice") === theme;
            button.setAttribute("aria-checked", selected ? "true" : "false");
            button.classList.toggle("theme-option--selected", selected);
        });
        const systemText = systemDark
            ? `Sistema: ${systemDark.matches ? "escuro" : "claro"}`
            : "Sistema: não informado";
        document.querySelectorAll("[data-theme-system]").forEach((el) => {
            el.textContent = systemText;
        });
    }

    function setTheme(theme) {
        if (!THEMES.includes(theme)) return;
        root.setAttribute("data-theme", theme);
        const secure = window.location.protocol === "https:" ? "; secure" : "";
        document.cookie = `theme=${theme}; path=/; max-age=${ONE_YEAR_S}; samesite=lax${secure}`;
        applyScheme();
        syncControls();
    }

    applyScheme();

    // No automático, acompanha a troca de tema do sistema sem recarregar a página
    if (systemDark) {
        const onSystemChange = () => {
            if (currentTheme() === "auto") applyScheme();
            syncControls();
        };
        if (systemDark.addEventListener) systemDark.addEventListener("change", onSystemChange);
        else if (systemDark.addListener) systemDark.addListener(onSystemChange);
    }

    function init() {
        syncControls();
        document.addEventListener("click", (event) => {
            const button = event.target.closest("[data-theme-choice]");
            if (!button) return;
            event.preventDefault();
            setTheme(button.getAttribute("data-theme-choice"));
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
