// Tema da interface (Claro, Escuro ou Automático, que acompanha o sistema operacional).
// A escolha fica no cookie "theme", gravado pelo navegador (public/scripts/theme.js), e o
// servidor já entrega o <html> com o tema certo, sem piscar a tela clara ao carregar.
const THEMES = ["light", "dark", "auto"];
const DEFAULT_THEME = "auto";
const THEME_COOKIE = "theme";

function readThemeCookie(cookieHeader) {
    if (!cookieHeader) return DEFAULT_THEME;
    for (const part of cookieHeader.split(";")) {
        const [name, ...rest] = part.trim().split("=");
        if (name === THEME_COOKIE) {
            const value = rest.join("=").trim();
            return THEMES.includes(value) ? value : DEFAULT_THEME;
        }
    }
    return DEFAULT_THEME;
}

function exposeTheme(req, res, next) {
    res.locals.theme = readThemeCookie(req.headers.cookie);
    next();
}

module.exports = { exposeTheme, readThemeCookie, THEMES, DEFAULT_THEME };
