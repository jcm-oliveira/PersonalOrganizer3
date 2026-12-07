// Tema da interface: Claro, Escuro ou Automático (acompanha o sistema operacional).
const { createAdminApp } = require("./helpers");

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const request = require("supertest");
const { readThemeCookie } = require("../src/middlewares/theme");

describe("Tema da interface", () => {
    const app = createAdminApp();

    it("lê a escolha do cookie e usa Automático quando não há escolha válida", () => {
        assert.equal(readThemeCookie(undefined), "auto");
        assert.equal(readThemeCookie("po.sid=abc"), "auto");
        assert.equal(readThemeCookie("po.sid=abc; theme=dark"), "dark");
        assert.equal(readThemeCookie("theme=light; outro=1"), "light");
        assert.equal(readThemeCookie("theme=auto"), "auto");
        assert.equal(readThemeCookie("theme=roxo"), "auto");
    });

    it("sem escolha, a página segue o sistema (esquema definido pelo theme.js)", async () => {
        const res = await request(app).get("/").expect(200);
        assert.match(res.text, /<html lang="pt-br" data-theme="auto">/);
        // Script externo no <head> (a CSP bloqueia scripts inline), antes dos estilos
        assert.match(
            res.text,
            /<head>[\s\S]*?<script src="\/scripts\/theme.js"><\/script>[\s\S]*?main.css[\s\S]*?<\/head>/,
        );
    });

    it("com Escuro ou Claro escolhido, o servidor já entrega o esquema no <html>", async () => {
        const dark = await request(app).get("/").set("Cookie", "theme=dark").expect(200);
        assert.match(dark.text, /<html lang="pt-br" data-theme="dark" data-color-scheme="dark">/);

        const light = await request(app).get("/").set("Cookie", "theme=light").expect(200);
        assert.match(
            light.text,
            /<html lang="pt-br" data-theme="light" data-color-scheme="light">/,
        );
    });

    it("mostra o tema no menu do usuário (após Alterar senha), com a opção atual marcada", async () => {
        const res = await request(app).get("/").set("Cookie", "theme=dark").expect(200);
        // Sem botão próprio na barra: as opções ficam no menu do usuário, antes de "Sair"
        assert.doesNotMatch(res.text, /id="themeDropdown"/);
        assert.match(
            res.text,
            /aria-labelledby="userDropdown"[\s\S]*?Alterar minha senha[\s\S]*?<h6 class="dropdown-header">Tema<\/h6>[\s\S]*?data-theme-choice="auto"[\s\S]*?Sair/,
        );
        for (const [value, label] of [
            ["light", "Claro"],
            ["dark", "Escuro"],
            ["auto", "Automático \\(sistema\\)"],
        ]) {
            assert.match(
                res.text,
                new RegExp(`data-theme-choice="${value}">[\\s\\S]*?${label}`),
                `opção ${value} ausente`,
            );
        }
        assert.match(
            res.text,
            /class="dropdown-item theme-option theme-option--selected"\s+role="menuitemradio" aria-checked="true"\s+data-theme-choice="dark"/,
        );
        assert.match(
            res.text,
            /class="dropdown-item theme-option"\s+role="menuitemradio" aria-checked="false"\s+data-theme-choice="auto"/,
        );
        // No Automático, espaço para o theme.js mostrar o tema que o sistema informa
        assert.match(res.text, /data-theme-system>/);
    });

    it("o CSS define as variáveis dos dois temas e o escuro só vale na tela", () => {
        const css = fs.readFileSync(
            path.join(__dirname, "..", "public", "styles", "parts", "main.css"),
            "utf8",
        );
        assert.match(css, /:root \{[\s\S]*?--po-surface: #ffffff;/);
        assert.match(css, /@media screen \{\s*html\[data-color-scheme="dark"\] \{\s*--po-surface:/);
    });
});
