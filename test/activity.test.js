process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "mysql://app_user:Senha123@localhost:3306/test";

const { describe, it, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const Activity = require("../src/model/ActivityModel");
const Lookups = require("../src/model/LookupModels");
const StudyModel = require("../src/model/StudyModel");
const { createApp } = require("../src/app");
const { TEST_ADMIN } = require("./helpers");

const app = createApp({ currentUser: TEST_ADMIN, csrf: false });

// Indicadores de Estudos do Dashboard (o administrador de teste pode ver Estudos)
function mockStudyDashboard() {
    return mock.method(StudyModel, "getDashboardData", async () => ({
        summary: [],
        avgOpenProgress: null,
        startedCount: 0,
        finishedYear: 0,
        hoursYear: 0,
        hoursTotal: 0,
        certificates: 0,
        inProgress: [],
        byArea: [],
        finishedByMonth: [],
    }));
}

describe("Módulo Activity (Painel de Vôo)", () => {
    afterEach(() => mock.restoreAll());

    it("lista as atividades ativas da primeira página", async () => {
        mock.method(Activity, "countActivities", async () => 1);
        // Só o bloco Programadas (activityTypeNotIn) traz a atividade
        const select = mock.method(Activity, "selectActivities", async ({ activityTypeIn }) =>
            activityTypeIn
                ? []
                : [
                      {
                          id: 1,
                          life_sphere: "Profissão e Carreira",
                          description: "Reunião de Governança",
                          activity_type: "Prioridade",
                          next_activity_date: "2026-10-10",
                          final_deadline: "2026-10-15",
                          day_period: "2 - Tarde",
                          scheduled_time: "14:00:00",
                          periodicity: "Semanal",
                          action_type: "Compromisso",
                          theme_organization: "[TI] - Escritório TI",
                          notes: "Próximas atividades a alinhar",
                          status: 1,
                      },
                  ],
        );

        const res = await request(app).get("/cms-Activity-Q").expect(200);

        // Uma consulta por bloco: Programadas (todos menos OS e Compras), OS e Compras
        assert.equal(select.mock.callCount(), 3);
        assert.deepEqual(
            select.mock.calls.map(({ arguments: [c] }) => [c.activityTypeIn, c.activityTypeNotIn]),
            [
                [undefined, ["Ordem de Serviço", "Lista de Compras"]],
                [["Ordem de Serviço"], undefined],
                [["Lista de Compras"], undefined],
            ],
        );
        // Padrão de 50 itens por página, já marcado no filtro
        assert.equal(select.mock.calls[0].arguments[0].limit, 50);
        assert.match(res.text, /<option value="50" selected>50<\/option>/);
        assert.match(res.text, /Atividades/);
        assert.match(res.text, /Reunião de Governança/);
        assert.match(res.text, /Profissão e Carreira/);
        // Lista por dia (visual da "Lista" do calendário): cabeçalho com dia da semana,
        // selo relativo e data por extenso; ponto com a cor da Esfera da Vida
        assert.match(res.text, /class="activity-daylist"/);
        assert.doesNotMatch(res.text, /class="table table-sm table-hover table-activity/);
        assert.match(
            res.text,
            /<span class="activity-daylist__weekday">sábado<\/span>\s*<span class="calendar-relative-day calendar-relative-day--past">há \d+ dias<\/span>\s*<span class="activity-daylist__date">10 de outubro de 2026<\/span>/,
        );
        assert.match(
            res.text,
            /<span class="activity-daylist__dot" title="Profissão e Carreira"\s+data-accent-color="#007bff"><\/span>/,
        );
        // Atrasada: só o farol fica vermelho (sem linha vermelha)
        assert.match(res.text, /<span class="badge badge-danger">\s*ATRASADO\s*<\/span>/);
        assert.doesNotMatch(res.text, /table-danger/);
        assert.match(
            res.text,
            /class="badge activity-status-badge activity-status-badge--inline" title="Status" style="background-color: #28a745; color: #212529;"/,
        );
        // Status ao lado do Tipo de Ação, não na coluna do farol
        assert.match(
            res.text,
            /<span class="activity-daylist__type-status">[\s\S]*?activity-status-badge--inline/,
        );
        // Farol abaixo do horário (sem coluna própria), para o título ganhar espaço
        assert.match(
            res.text,
            /<td class="activity-daylist__time">(?:(?!<\/td>)[\s\S])*<span class="c-dayprox activity-daylist__light" title="Farol">\s*<span class="badge badge-danger">ATRASADO<\/span>/,
        );
        assert.doesNotMatch(res.text, /activity-daylist__badges/);
        // Editar leva a consulta de origem: salvar volta para ela
        // (sem filtros: a consulta volta sem parâmetros)
        assert.match(res.text, /href="\/cms-Activity-U\/1\?returnTo=%2Fcms-Activity-Q"/);
        // O atributo do botão Remarcar continua em ISO
        assert.match(res.text, /data-next-date="2026-10-10"/);
        // Horário e período do dia (sem o prefixo "2 - ")
        const timeCell = res.text.match(/<td class="activity-daylist__time">([\s\S]*?)<\/td>/)[1];
        assert.match(timeCell, /<span class="activity-daylist__time-range">14:00<\/span>/);
        assert.match(timeCell, /title="Período do dia">[\s\S]*Tarde<\/span>/);
        // Nome com Esfera da Vida e Tipo de Ação abaixo; prazo final com os dias
        const titleCell = res.text.match(/<td class="activity-daylist__title">([\s\S]*?)<\/td>/)[1];
        assert.match(
            titleCell,
            /Reunião de Governança[\s\S]*<span class="activity-daylist__meta"><span title="Esfera da Vida">[\s\S]*Profissão e Carreira<\/span><span aria-hidden="true"> · <\/span><span class="activity-daylist__type-status"><span title="Tipo de Ação">[\s\S]*Compromisso<\/span><span class="badge activity-status-badge activity-status-badge--inline"[^>]*><span class="sr-only">Status: <\/span>Ativo<\/span>/,
        );
        assert.match(titleCell, /fa-flag-checkered[\s\S]*15\/10\/2026 \(há \d+ dias\)/);
        assert.doesNotMatch(titleCell, /Prioridade/);
    });

    it("renderiza a tela de dashboard com o quadrante de status das atividades", async () => {
        mockStudyDashboard();
        mock.method(Activity, "getActivityStats", async () => ({
            prazoFinal7Dias: 2,
            vencidas: 9,
            proximos7Dias: 10,
            entre7e15Dias: 5,
            programadas: 93,
            ordensServico: 17,
            listasCompras: 4,
            totalAtivos: 295,
        }));

        mock.method(Activity, "getActivityDistribution", async () => ({
            bySphere: [],
            byActionType: [],
            byActivityType: [],
            byStatus: [],
            bySchedule: [],
        }));

        const res = await request(app).get("/dashboard").expect(200);

        assert.match(res.text, /Status das Atividades/);
        assert.match(res.text, /Atividades vencidas/);
        assert.match(res.text, /9/);
        // Contagem por Tipo de Atividade, com link para a consulta filtrada
        assert.match(
            res.text,
            /activityType=Programada" class="text-dark">Atividades Programadas<\/a>/,
        );
        assert.match(
            res.text,
            /activityType=Ordem%20de%20Servi%C3%A7o" class="text-dark">Ordens de Serviço/,
        );
        assert.match(
            res.text,
            /activityType=Lista%20de%20Compras" class="text-dark">Listas de Compras/,
        );
        assert.match(res.text, /93/);
        assert.match(res.text, /Balanceamento das atividades/);
        assert.match(res.text, /Nenhuma atividade para exibir\./);
    });

    it("renderiza os gráficos de balanceamento no dashboard", async () => {
        mockStudyDashboard();
        mockLookupsWithStatuses();
        mock.method(Lookups.LifeSphereModel, "selectActiveOptionsWithColor", async () => [
            { id: 1, name: "Profissão e Carreira", color_code: "#007bff" },
            { id: 2, name: "Saúde e Esporte", color_code: "#28a745" },
            { id: 3, name: "Bens e Finanças", color_code: "#fd7e14" },
        ]);
        mock.method(Lookups.LifeSphereModel, "selectAllWithColor", async () => [
            { id: 1, name: "Profissão e Carreira", color_code: "#007bff" },
            { id: 2, name: "Saúde e Esporte", color_code: "#28a745" },
            { id: 3, name: "Bens e Finanças", color_code: "#fd7e14" },
        ]);
        mock.method(Lookups.ActionTypeModel, "selectActiveOptions", async () => [
            { id: 1, name: "Compromisso" },
            { id: 2, name: "Tarefa" },
        ]);
        mock.method(Activity, "getActivityStats", async () => ({
            prazoFinal7Dias: 0,
            vencidas: 0,
            proximos7Dias: 0,
            entre7e15Dias: 0,
            programadas: 0,
            ordensServico: 0,
            listasCompras: 0,
            totalAtivos: 4,
        }));
        const distribution = mock.method(Activity, "getActivityDistribution", async () => ({
            bySphere: [
                { label: "Profissão e Carreira", total: 3 },
                { label: "Saúde e Esporte", total: 1 },
            ],
            byActionType: [
                { label: "Compromisso", total: 2 },
                { label: "Não informado", total: 2 },
            ],
            byActivityType: [{ label: "Prioridade", total: 4 }],
            byStatus: [
                { statusId: 1, total: 4 },
                { statusId: 4, total: 1 },
            ],
            bySchedule: [
                { bucket: "ATRASADO", total: 1 },
                { bucket: "MAIS_15", total: 3 },
            ],
        }));

        const res = await request(app).get("/dashboard").expect(200);
        const text = res.text.replace(/\s+/g, " ");

        assert.match(distribution.mock.calls[0].arguments[0], /^\d{4}-\d{2}-\d{2}$/);
        // Esfera da Vida: cor do cadastro, % do total e largura relativa à maior barra
        assert.match(
            text,
            /title="Profissão e Carreira: 3 atividades \(75%\)"[^]*?data-bar-width="100" data-bg-color="#007bff"/,
        );
        assert.match(
            text,
            /title="Saúde e Esporte: 1 atividade \(25%\)"[^]*?data-bar-width="33.3" data-bg-color="#28a745"/,
        );
        // Esfera sem atividades aparece com zero (é parte do balanceamento)
        assert.match(text, /title="Bens e Finanças: 0 atividades \(0%\)"/);
        assert.match(
            text,
            /href="\/cms-Activity-Q\?status=visible&amp;lifeSphere=Bens\+e\+Finan%C3%A7as"/,
        );
        // Status: todas as atividades, com cor do cadastro e link para o filtro
        assert.match(text, /title="Pendente: 4 atividades \(80%\)"[^]*?data-bg-color="#28a745"/);
        assert.match(text, /href="\/cms-Activity-Q\?status=4"/);
        // Tipo de Ação: "Não informado" sem link
        assert.match(text, /<span class="hbar-label"> Não informado <\/span>/);
        assert.match(text, /title="Tarefa: 0 atividades \(0%\)"/);
        // Próxima atividade: ordem fixa (Atrasado primeiro)
        assert.match(text, /title="Atrasado: 1 atividade \(25%\)"[^]*?title="Hoje: 0 atividades/);
        assert.match(text, /src="\/scripts\/dashboard-charts.js"/);
    });

    it("renderiza a tela inicial com logotipo e atalhos", async () => {
        const res = await request(app).get("/").expect(200);

        // Identidade visual: 7lifes, com o slogan abaixo
        assert.match(res.text, /<h1 class="home-title brand-name">7lifes<\/h1>/);
        assert.match(
            res.text,
            /<p class="lead text-muted mb-0 brand-slogan">Your personal organizer<\/p>/,
        );
        assert.match(res.text, /Atividades/);
        assert.match(res.text, /Gestão/);
        assert.match(
            res.text,
            /<a class="card dashboard-shortcut h-100" href="\/cms-Calendar">[\s\S]*?Calendário/,
        );
        // Periodicidade foi substituída pela Repetição: fora do menu e da tela inicial
        assert.doesNotMatch(res.text, /cms-Periodicity-Q/);
    });

    it("insere uma atividade válida com campos obrigatórios e complementares (PRG)", async () => {
        const insert = mock.method(Activity, "insertActivity", async () => 10);

        const res = await request(app)
            .post("/cms-Activity-C")
            .type("form")
            .send({
                life_sphere: "Profissão e Carreira",
                description: "PROJETO CCB: Simulador DCR",
                activity_type: "Prioridade",
                next_activity_date: "2026-10-20",
                final_deadline: "2026-10-30",
                day_period: "1 - Manhã",
                scheduled_time: "09:30",
                duration_hours: "1,5",
                periodicity: "Única",
                action_type: "Tarefa",
                theme_organization: "[TI] - Projetos",
                notes: "Revisar protótipo",
                status: "1",
            })
            .expect(303);

        assert.equal(res.headers.location, "/cms-Activity-Q?msg=created");
        assert.equal(insert.mock.callCount(), 1);
        assert.deepEqual(insert.mock.calls[0].arguments[0], {
            life_sphere: "Profissão e Carreira",
            description: "PROJETO CCB: Simulador DCR",
            activity_type: "Prioridade",
            next_activity_date: "2026-10-20",
            final_deadline: "2026-10-30",
            day_period: "1 - Manhã",
            scheduled_time: "09:30:00",
            duration_hours: 1.5,
            recurrence_rule: null,
            action_type: "Tarefa",
            theme_organization: "[TI] - Projetos",
            notify_before_minutes: 15, // padrão quando não informado
            notes: "Revisar protótipo",
            status: 1,
        });
    });

    it("rejeita formulário sem campos obrigatórios (nome) e devolve 422", async () => {
        const insert = mock.method(Activity, "insertActivity", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-C")
            .type("form")
            .send({
                life_sphere: "Profissão e Carreira",
                description: "   ",
                next_activity_date: "",
                status: "1",
            })
            .expect(422);

        assert.equal(insert.mock.callCount(), 0);
        assert.match(res.text, /Informe o nome da atividade\./);
    });

    it("cadastra atividade sem data da próxima atividade", async () => {
        const insert = mock.method(Activity, "insertActivity", async () => 1);

        await request(app)
            .post("/cms-Activity-C")
            .type("form")
            .send({
                life_sphere: "Profissão e Carreira",
                description: "Atividade sem data",
                next_activity_date: "",
                status: "1",
            })
            .expect(303);

        assert.equal(insert.mock.callCount(), 1);
        assert.equal(insert.mock.calls[0].arguments[0].next_activity_date, null);
        assert.equal(insert.mock.calls[0].arguments[0].recurrence_rule, null);
    });

    it("exige a data da próxima atividade quando há repetição", async () => {
        const insert = mock.method(Activity, "insertActivity", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-C")
            .type("form")
            .send({
                life_sphere: "Profissão e Carreira",
                description: "Atividade recorrente sem data",
                next_activity_date: "",
                recurrence_freq: "DAILY",
                recurrence_interval: "1",
                status: "1",
            })
            .expect(422);

        assert.equal(insert.mock.callCount(), 0);
        assert.match(res.text, /Informe a data da próxima atividade para usar a repetição\./);
    });

    it("carrega tela de visualização de atividade existente", async () => {
        mock.method(Activity, "selectActivityById", async () => ({
            id: 15,
            life_sphere: "Família, Lazer e Social",
            description: "Backup Celular e PC",
            activity_type: "Prioridade",
            next_activity_date: "2026-10-25",
            final_deadline: null,
            day_period: null,
            scheduled_time: null,
            periodicity: null,
            action_type: null,
            theme_organization: null,
            notes: "Verificar HD externo",
            status: 1,
        }));

        const res = await request(app).get("/cms-Activity-V/15").expect(200);

        assert.match(res.text, /Atividade nº 15/);
        assert.match(res.text, /Backup Celular e PC/);
        assert.match(res.text, /Verificar HD externo/);
    });

    it("atualiza uma atividade existente com sucesso", async () => {
        const update = mock.method(Activity, "updateActivity", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-U/15")
            .type("form")
            .send({
                life_sphere: "Família, Lazer e Social",
                description: "Backup Celular e PC atualizado",
                activity_type: "Normal",
                next_activity_date: "2026-10-28",
                status: "1",
            })
            .expect(303);

        assert.equal(res.headers.location, "/cms-Activity-Q?msg=updated");
        assert.equal(update.mock.callCount(), 1);
    });

    it("carrega tela de edição com a cor da esfera e indicador visual", async () => {
        mock.method(Activity, "selectActivityById", async () => ({
            id: 15,
            life_sphere: "Profissão e Carreira",
            description: "Backup Celular e PC",
            activity_type: "Prioridade",
            next_activity_date: "2026-10-25",
            final_deadline: null,
            day_period: null,
            scheduled_time: null,
            periodicity: null,
            action_type: null,
            theme_organization: null,
            notes: "Verificar HD externo",
            status: 1,
        }));

        const res = await request(app).get("/cms-Activity-U/15").expect(200);

        assert.match(res.text, /Editar Atividade nº 15/);
        // Cor da esfera num quadradinho dentro do campo (via data-color), sem selo no rótulo
        assert.doesNotMatch(res.text, /id="life_sphere_badge"/);
        assert.match(res.text, /<span class="sphere-select__swatch" id="life_sphere_swatch"/);
        assert.match(res.text, /data-color="#007bff"/);
    });

    it("pinta a linha com a cor da esfera, inclusive de esfera inativa", async () => {
        mock.method(Lookups.LifeSphereModel, "selectActiveOptionsWithColor", async () => [
            { id: 1, name: "Profissão e Carreira", color_code: "#007bff" },
        ]);
        mock.method(Lookups.LifeSphereModel, "selectAllWithColor", async () => [
            { id: 1, name: "Profissão e Carreira", color_code: "#007bff" },
            { id: 2, name: "Esfera Antiga", color_code: "#6f42c1" },
        ]);
        for (const model of [
            "ActivityTypeModel",
            "DayPeriodModel",
            "PeriodicityModel",
            "ActionTypeModel",
            "ThemeOrganizationModel",
        ]) {
            mock.method(Lookups[model], "selectActiveOptions", async () => []);
        }
        mock.method(Lookups.ActivityStatusModel, "selectActiveOptionsWithStyle", async () => [
            { id: 1, name: "Ativo", visibility: 1, color_code: "#28a745" },
        ]);
        mock.method(Activity, "countActivities", async () => 1);
        mock.method(Activity, "selectActivities", async () => [
            {
                id: 7,
                life_sphere: "esfera antiga ",
                description: "Atividade de esfera inativa",
                activity_type: "Normal",
                next_activity_date: "2099-01-01",
                final_deadline: null,
                status: 1,
            },
        ]);

        const res = await request(app).get("/cms-Activity-Q").expect(200);

        assert.match(
            res.text,
            /<span class="activity-daylist__dot" title="esfera antiga "\s+data-accent-color="#6f42c1"><\/span>/,
        );
    });

    it("considera a data de hoje como HOJE (0 dias), sem deslocamento de fuso horário", () => {
        const {
            calculateDaysDiff,
            toDateOnlyString,
            enrichActivity,
        } = require("../src/validation/activitySchemas");
        for (const hour of [0, 10, 22, 23]) {
            const ref = new Date(2026, 9, 13, hour, 30); // 13/10/2026 em horário local
            assert.equal(calculateDaysDiff("2026-10-13", ref), 0);
            assert.equal(calculateDaysDiff("2026-10-14", ref), 1);
            assert.equal(calculateDaysDiff("2026-10-12", ref), -1);
            assert.equal(calculateDaysDiff(new Date(2026, 9, 13), ref), 0); // Date vindo do MySQL
            assert.equal(toDateOnlyString(ref), "2026-10-13");
            assert.equal(
                enrichActivity({ next_activity_date: "2026-10-13" }, ref).next_activity_day_label,
                "HOJE",
            );
        }
    });

    it("farol: atividade de hoje com horário fica ATRASADO 5 min após o início", () => {
        const {
            enrichActivity,
            getOverdueReference,
        } = require("../src/validation/activitySchemas");
        const act = { next_activity_date: "2026-10-13", scheduled_time: "09:00:00" };
        const at = (h, m) => enrichActivity(act, new Date(2026, 9, 13, h, m));

        // Antes do limite: HOJE, com o momento em que passa a atrasada
        assert.equal(at(9, 4).next_activity_day_label, "HOJE");
        assert.equal(at(9, 4).traffic_light, "HOJE");
        assert.equal(at(9, 4).overdue_at, "2026-10-13T09:05:00");
        // Início + 5 min: ATRASADO
        assert.equal(at(9, 5).next_activity_day_label, "ATRASADO");
        assert.equal(at(9, 5).traffic_light, "ATRASADA");
        assert.equal(at(9, 5).overdue_at, null);
        // Sem horário: continua HOJE durante o dia
        const allDay = enrichActivity(
            { next_activity_date: "2026-10-13" },
            new Date(2026, 9, 13, 23, 0),
        );
        assert.equal(allDay.next_activity_day_label, "HOJE");
        assert.equal(allDay.overdue_at, null);

        // Referência usada nas consultas (filtro e dashboard)
        assert.deepEqual(getOverdueReference(new Date(2026, 9, 13, 9, 5, 30)), {
            todayStr: "2026-10-13",
            overdueTime: "09:00:30",
        });
        // Logo após a meia-noite nenhuma atividade de hoje está atrasada pelo horário
        assert.equal(getOverdueReference(new Date(2026, 9, 13, 0, 3)).overdueTime, null);
    });

    it("farol AGORA quando o status é Em andamento (mesmo vencida)", async () => {
        const { isInProgressStatus } = require("../src/validation/activitySchemas");
        assert.equal(isInProgressStatus("Em andamento"), true);
        assert.equal(isInProgressStatus("  EM ANDAMENTO "), true);
        assert.equal(isInProgressStatus("Pendente"), false);

        mockLookupsWithStatuses(); // status 2 = "Em andamento"
        mock.method(Activity, "countActivities", async () => 1);
        mock.method(Activity, "selectActivities", async ({ activityTypeIn }) =>
            activityTypeIn
                ? []
                : [
                      {
                          id: 61,
                          life_sphere: "Profissão e Carreira",
                          description: "Em execução",
                          activity_type: "Programada",
                          next_activity_date: "2026-01-10", // já vencida
                          scheduled_time: "09:00:00",
                          status: 2,
                      },
                      {
                          id: 62,
                          life_sphere: "Profissão e Carreira",
                          description: "Pendente vencida",
                          activity_type: "Programada",
                          next_activity_date: "2026-01-10",
                          scheduled_time: "09:00:00",
                          status: 1,
                      },
                  ],
        );

        const res = await request(app).get("/cms-Activity-Q?status=all").expect(200);
        const row = (text) =>
            res.text.match(
                new RegExp(`<tr [^>]*>(?:(?!</tr>)[\\s\\S])*?${text}[\\s\\S]*?</tr>`),
            )[0];

        // Em andamento: AGORA (roxo), sem troca automática para atrasada nem linha vermelha
        const inProgress = row("Em execução");
        assert.match(inProgress, /<span class="badge badge-now">\s*AGORA\s*<\/span>/);
        assert.doesNotMatch(inProgress, /data-overdue-at|table-danger/);
        // Outro status: continua ATRASADO
        assert.match(
            row("Pendente vencida"),
            /<span class="badge badge-danger">\s*ATRASADO\s*<\/span>/,
        );
        // Remarcar leva o horário atual para o pop-up
        assert.match(inProgress, /data-next-date="2026-01-10"\s+data-scheduled-time="09:00"/);
        assert.match(res.text, /name="scheduled_time" aria-describedby="reschedule_time_help"/);
    });

    it("Atividades Programadas: ordem por data, depois horário e, por fim, as sem horário", async () => {
        const { pool } = require("../src/db/config");
        const query = mock.method(pool, "query", async () => [[]]);

        await Activity.selectActivities({ status: null, limit: 50, offset: 0 });
        assert.match(
            query.mock.calls[0].arguments[0],
            /ORDER BY next_activity_date IS NULL, next_activity_date ASC, scheduled_time IS NULL, scheduled_time ASC, id DESC/,
        );

        // Blocos OS e Compras: grupo do status (Em andamento, Pendente, Concluído,
        // Cancelado, demais) e, dentro dele, a sequência manual (setas)
        await Activity.selectActivities({ status: null, limit: 50, offset: 0, manualOrder: true });
        const sql = query.mock.calls[1].arguments[0];
        assert.match(sql, /ORDER BY status_rank ASC, sort_order ASC, id ASC/);
        assert.match(
            sql,
            /WHEN 'Em andamento' THEN 1\s*WHEN 'Pendente' THEN 2\s*WHEN 'Concluído' THEN 3[\s\S]*WHEN 'Cancelado' THEN 4[\s\S]*ELSE 5/,
        );
    });

    it("farol usa o horário de Brasília, independente do fuso do servidor", () => {
        const {
            enrichActivity,
            getOverdueReference,
        } = require("../src/validation/activitySchemas");
        // O app (config/env) fixa o fuso da aplicação
        assert.equal(process.env.TZ, "America/Sao_Paulo");

        // 26/10/2026 03:30 UTC = 26/10 00:30 em Brasília (nos EUA ainda seria dia 25)
        assert.deepEqual(getOverdueReference(new Date("2026-10-26T03:30:00Z")), {
            todayStr: "2026-10-26",
            overdueTime: "00:25:00",
        });
        // 25/10/2026 17:06 UTC = 14:06 em Brasília: atividade de hoje às 14:00 já atrasada
        const at = new Date("2026-10-25T17:06:00Z");
        const act = { next_activity_date: "2026-10-25", scheduled_time: "14:00:00" };
        assert.equal(enrichActivity(act, at).next_activity_day_label, "ATRASADO");
        // 14:04 em Brasília: ainda HOJE (atrasada só 5 min após o início)
        const before = new Date("2026-10-25T17:04:00Z");
        assert.equal(enrichActivity(act, before).next_activity_day_label, "HOJE");
    });

    it("filtro Atrasadas recebe a referência de horário do farol", async () => {
        mock.method(Activity, "countActivities", async () => 0);
        const select = mock.method(Activity, "selectActivities", async () => []);

        await request(app).get("/cms-Activity-Q").query({ trafficLight: "ATRASADA" }).expect(200);

        const criteria = select.mock.calls[0].arguments[0];
        assert.equal(criteria.trafficLight, "ATRASADA");
        assert.match(criteria.todayStr, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(
            criteria.overdueTime === null || /^\d{2}:\d{2}:\d{2}$/.test(criteria.overdueTime),
        );
    });

    it("calcula o rótulo do Dia Próx. conforme a regra da planilha", () => {
        const { getNextActivityDayLabel } = require("../src/validation/activitySchemas");
        const ref = new Date(2026, 9, 13); // terça-feira, 13/10/2026
        assert.equal(getNextActivityDayLabel(-3, ref), "ATRASADO");
        assert.equal(getNextActivityDayLabel(0, ref), "HOJE");
        assert.equal(getNextActivityDayLabel(1, ref), "AMANHÃ");
        assert.equal(getNextActivityDayLabel(2, ref), "QUINTA");
        assert.equal(getNextActivityDayLabel(5, ref), "DOMINGO");
        assert.equal(getNextActivityDayLabel(6, ref), "SEGUNDA");
        assert.equal(getNextActivityDayLabel(15, ref), "QUARTA");
        assert.equal(getNextActivityDayLabel(16, ref), "MAIS DE 15 DIAS");
        assert.equal(getNextActivityDayLabel(null, ref), "-");
    });

    it("calcula a cor de texto com contraste adequado sobre a cor da esfera", () => {
        const { getContrastTextColor } = require("../src/validation/activitySchemas");
        assert.equal(getContrastTextColor("#ffc107"), "#212529");
        assert.equal(getContrastTextColor("#6f42c1"), "#ffffff");
        assert.equal(getContrastTextColor("#000"), "#ffffff");
        assert.equal(getContrastTextColor("invalida"), null);
        assert.equal(getContrastTextColor(null), null);
    });

    it("carrega tela de inserção e renderiza o select de Organização por Tema igual aos demais", async () => {
        const res = await request(app).get("/cms-Activity-C").expect(200);

        assert.match(res.text, /<select[^>]*id="theme_organization"/);
        assert.match(res.text, /<option value="">\(Nenhum\)<\/option>/);
    });

    it("tela com todas as atividades: todos os tipos, status visíveis, mesmo filtro e ações", async () => {
        const count = mock.method(Activity, "countActivities", async () => 2);
        const select = mock.method(Activity, "selectActivities", async () => [
            {
                id: 41,
                description: "Reunião",
                activity_type: "Programada",
                next_activity_date: "2026-10-20",
                status: 1,
            },
            {
                id: 42,
                description: "Trocar lâmpada",
                activity_type: "Ordem de Serviço",
                next_activity_date: null,
                status: 1,
            },
        ]);

        const res = await request(app).get("/cms-Activity-L").expect(200);

        // Uma consulta só: sem filtro de tipo (blocos) e com os status visíveis por padrão
        assert.equal(count.mock.callCount(), 1);
        assert.equal(select.mock.callCount(), 1);
        const criteria = select.mock.calls[0].arguments[0];
        assert.equal(criteria.status, "visible");
        assert.match(res.text, /<option value="visible" selected>Visíveis por padrão<\/option>/);
        assert.doesNotMatch(res.text, /Filtros aplicados/);
        assert.equal(criteria.activityTypeIn, undefined);
        assert.equal(criteria.activityTypeNotIn, undefined);

        assert.match(res.text, /<h1 class="h3 mb-0 text-dark">Todas as Atividades<\/h1>/);
        assert.match(res.text, /activity-th-label">Tipo de Atividade</);
        // Aqui o cabeçalho da tabela continua visível, com a coluna Prazo Final
        assert.doesNotMatch(res.text, /table-activity--headless/);
        assert.match(res.text, /activity-th-label">Prazo Final</);
        assert.match(res.text, /<td class="c-deadline align-middle text-center">/);
        assert.match(
            res.text,
            /<td class="c-activity-type align-middle text-center">\s*Ordem de Serviço\s*<\/td>/,
        );
        // Mesmo filtro (enviado para esta tela), mesmas ações e retorno para esta tela
        assert.match(
            res.text,
            /<form class="modal-content" method="get" action="\/cms-Activity-L">/,
        );
        assert.match(res.text, /href="\/cms-Activity-U\/42\?returnTo=%2Fcms-Activity-L%3F/);
        assert.match(res.text, /data-target="#rescheduleModal"/);
        assert.match(res.text, /name="returnTo" value="\/cms-Activity-L\?status=visible&amp;/);
        assert.match(res.text, /href="\/cms-Activity-C\?returnTo=%2Fcms-Activity-L%3F/);
        // Ícone de banco de dados no menu, ao lado da engrenagem
        assert.match(
            res.text,
            /href="\/cms-Activity-L"\s+title="Todas as Atividades"[\s\S]*?fa-database/,
        );
        // Botões de filtro rápido por Esfera da Vida (iniciais), nenhum marcado
        assert.match(res.text, /class="sphere-quick-filter"/);
        assert.match(
            res.text,
            /title="Filtrar: Família, Lazer e Social"[\s\S]*?<span aria-hidden="true">FL<\/span>/,
        );
        assert.doesNotMatch(res.text, /aria-pressed="true"/);
    });

    it("tela com todas as atividades: botão de esfera marcado filtra e desmarca", async () => {
        mock.method(Activity, "countActivities", async () => 0);
        const select = mock.method(Activity, "selectActivities", async () => []);
        const sphere = "Profissão e Carreira";

        const res = await request(app)
            .get(`/cms-Activity-L?lifeSphere=${encodeURIComponent(sphere)}`)
            .expect(200);

        assert.equal(select.mock.calls[0].arguments[0].lifeSphere, sphere);
        const active = res.text.match(/<a class="sphere-quick-filter__btn active"[^>]*>/);
        assert.ok(active, "botão da esfera marcado");
        assert.match(active[0], /aria-pressed="true"/);
        // Clicar de novo remove o filtro da esfera, mantendo os demais
        assert.match(
            active[0],
            /href="\/cms-Activity-L\?status=visible&amp;search=&amp;lifeSphere=&amp;/,
        );
        assert.match(res.text, /Filtros aplicados/);
    });

    it("editar, cadastrar e excluir voltam para a tela de consulta de origem", async () => {
        mock.method(Activity, "selectActivityById", async () => ({
            id: 41,
            life_sphere: "Profissão e Carreira",
            description: "Reunião",
            activity_type: "Programada",
            next_activity_date: "2026-10-20",
            status: 1,
        }));
        mock.method(Activity, "updateActivity", async () => 1);
        mock.method(Activity, "insertActivity", async () => 99);
        mock.method(Activity, "deleteActivity", async () => 1);
        const origin = "/cms-Activity-L?status=all&page=2";
        const form = {
            life_sphere: "Profissão e Carreira",
            description: "Reunião",
            activity_type: "Programada",
            status: "1",
            returnTo: origin,
        };

        // A tela de edição guarda a origem (campo oculto, "Voltar" e exclusão)
        const page = await request(app)
            .get(`/cms-Activity-U/41?returnTo=${encodeURIComponent(origin)}`)
            .expect(200);
        const escaped = "/cms-Activity-L?status=all&amp;page=2";
        assert.match(
            page.text,
            new RegExp(`name="returnTo" value="${escaped.replace(/[?]/g, "\\?")}"`),
        );
        assert.match(
            page.text,
            new RegExp(`href="${escaped.replace(/[?]/g, "\\?")}"\\s+title="Voltar à Lista"`),
        );

        const saved = await request(app)
            .post("/cms-Activity-U/41")
            .type("form")
            .send(form)
            .expect(303);
        assert.equal(saved.headers.location, `${origin}&msg=updated`);
        const created = await request(app)
            .post("/cms-Activity-C")
            .type("form")
            .send(form)
            .expect(303);
        assert.equal(created.headers.location, `${origin}&msg=created`);
        const removed = await request(app)
            .post("/cms-Activity-D/41")
            .type("form")
            .send({ returnTo: origin })
            .expect(303);
        assert.equal(removed.headers.location, `${origin}&msg=deleted`);

        // Destino fora das telas de consulta é ignorado (sem redirecionamento aberto)
        const outside = await request(app)
            .post("/cms-Activity-U/41")
            .type("form")
            .send({ ...form, returnTo: "https://exemplo.com/" })
            .expect(303);
        assert.equal(outside.headers.location, "/cms-Activity-Q?msg=updated");
        const evil = await request(app)
            .get(`/cms-Activity-U/41?returnTo=${encodeURIComponent("https://exemplo.com/")}`)
            .expect(200);
        assert.match(evil.text, /name="returnTo" value="\/cms-Activity-Q"/);
    });

    it("ações rápidas voltam para a tela de origem (todas as atividades)", async () => {
        mock.method(Activity, "updateNextActivitySchedule", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-R/41")
            .type("form")
            .send({
                next_activity_date: "2026-11-02",
                returnTo: "/cms-Activity-L?status=all&page=2",
            })
            .expect(303);

        assert.equal(res.headers.location, "/cms-Activity-L?status=all&page=2&msg=rescheduled");
    });

    it("setas de sequência: move a atividade (JSON pelo script ou redirecionando)", async () => {
        const move = mock.method(Activity, "moveActivity", async () => true);

        const json = await request(app)
            .post("/cms-Activity-M/7")
            .set("Accept", "application/json")
            .type("form")
            .send({ direction: "up" })
            .expect(200);
        assert.deepEqual(json.body, { ok: true, moved: true });
        assert.deepEqual(move.mock.calls[0].arguments, [7, "up"]);

        // Sem JavaScript: volta para a consulta de origem, sem mensagem
        const html = await request(app)
            .post("/cms-Activity-M/7")
            .type("form")
            .send({ direction: "down", returnTo: "/cms-Activity-Q?pageService=2" })
            .expect(303);
        assert.equal(html.headers.location, "/cms-Activity-Q?pageService=2");
        assert.deepEqual(move.mock.calls[1].arguments, [7, "down"]);

        await request(app)
            .post("/cms-Activity-M/7")
            .set("Accept", "application/json")
            .type("form")
            .send({ direction: "lado" })
            .expect(422);
        assert.equal(move.mock.callCount(), 2);
    });

    it("blocos OS e Compras: ordem manual e setas (subir desabilitada no primeiro)", async () => {
        mock.method(Activity, "countActivities", async () => 2);
        const select = mock.method(Activity, "selectActivities", async ({ activityTypeIn }) =>
            activityTypeIn?.[0] === "Lista de Compras"
                ? [
                      {
                          id: 31,
                          description: "Arroz",
                          activity_type: "Lista de Compras",
                          status: 1,
                      },
                      {
                          id: 32,
                          description: "Feijão",
                          activity_type: "Lista de Compras",
                          status: 1,
                      },
                  ]
                : [],
        );

        const res = await request(app).get("/cms-Activity-Q").expect(200);

        // Programadas pela data; OS e Compras pela sequência manual
        assert.deepEqual(
            select.mock.calls.map(({ arguments: [c] }) => c.manualOrder ?? false),
            [false, true, true],
        );
        const shopping = res.text.match(
            /aria-labelledby="activityBlock-shopping">([\s\S]*?)<\/section>/,
        )[1];
        assert.match(shopping, /data-sortable-list data-first-page="true" data-last-page="true"/);
        // Subir/Descer dentro do menu "⋮" de cada item
        const arrows = [...shopping.matchAll(/data-move="(up|down)"\s*(disabled)?>/g)].map(
            (m) => `${m[1]}${m[2] ? ":off" : ""}`,
        );
        assert.deepEqual(arrows, ["up:off", "down", "up", "down:off"]);
        assert.match(shopping, /<\/i> Subir\s*<\/button>[\s\S]*?<\/i> Descer\s*<\/button>/);
        assert.match(shopping, /action="\/cms-Activity-M\/31"/);
    });

    it("blocos OS e Compras: agrupados por status e setas só dentro do grupo", async () => {
        mock.method(Activity, "countActivities", async () => 3);
        const item = (id, description, status_rank) => ({
            id,
            description,
            activity_type: "Ordem de Serviço",
            status: 1,
            status_rank,
        });
        // O model já devolve na ordem do grupo: Em andamento (1), Pendente (2)...
        mock.method(Activity, "selectActivities", async ({ activityTypeIn }) =>
            activityTypeIn?.[0] === "Ordem de Serviço"
                ? [
                      item(41, "Pintar portão", 1),
                      item(42, "Trocar torneira", 2),
                      item(43, "Limpar calha", 2),
                  ]
                : [],
        );

        const res = await request(app).get("/cms-Activity-Q").expect(200);
        const service = res.text.match(
            /aria-labelledby="activityBlock-service">([\s\S]*?)<\/section>/,
        )[1];
        assert.deepEqual(
            [...service.matchAll(/data-status-rank="(\d*)"/g)].map((m) => m[1]),
            ["1", "2", "2"],
        );
        const arrows = [...service.matchAll(/data-move="(up|down)"\s*(disabled)?>/g)].map(
            (m) => `${m[1]}${m[2] ? ":off" : ""}`,
        );
        // 41 é o único Em andamento; 42 e 43 trocam entre si
        assert.deepEqual(arrows, ["up:off", "down:off", "up:off", "down", "up", "down:off"]);
    });

    it("mensagem após uma ação tem botão de fechar e fecha sozinha após 5 segundos", async () => {
        mock.method(Activity, "countActivities", async () => 0);
        mock.method(Activity, "selectActivities", async () => []);

        const res = await request(app).get("/cms-Activity-Q?msg=updated").expect(200);

        assert.match(
            res.text,
            /<div class="alert alert-success alert-dismissible fade show" role="alert" data-auto-dismiss="5000">/,
        );
        assert.match(
            res.text,
            /<button type="button" class="close" data-dismiss="alert" aria-label="Fechar">/,
        );
        assert.match(res.text, /<script src="\/scripts\/flash-messages.js"><\/script>/);
    });

    it("formulário organizado em seções, na ordem definida", async () => {
        const res = await request(app).get("/cms-Activity-C").expect(200);

        const sections = [
            ...res.text.matchAll(/<h5[^>]*>\s*<i[^>]*><\/i>\s*([^<]+?)\s*<\/h5>/g),
        ].map((m) => m[1]);
        assert.deepEqual(sections, [
            "Informações Básicas",
            "Agendamento Programado",
            "Repetição",
            "Informações Complementares",
        ]);
        const fields = [...res.text.matchAll(/<label for="([a-z_]+)"/g)]
            .map((m) => m[1])
            .filter((id) => !id.startsWith("recurrence_"));
        assert.deepEqual(fields, [
            "life_sphere",
            "description",
            "activity_type",
            "theme_organization",
            "status",
            "next_activity_date",
            "action_type",
            "day_period",
            "scheduled_time",
            "duration_hours",
            "final_deadline",
            "notify_before_minutes",
            "notes",
        ]);
        assert.match(
            res.text,
            /<label for="description">\s*Nome <span class="text-danger">\*<\/span>/,
        );
    });

    it("carrega tela de inserção com a data da próxima atividade em branco", async () => {
        const res = await request(app).get("/cms-Activity-C").expect(200);

        assert.match(res.text, /id="next_activity_date" name="next_activity_date" value=""/);
    });

    function mockLookupsWithStatuses() {
        mock.method(Lookups.LifeSphereModel, "selectActiveOptionsWithColor", async () => []);
        mock.method(Lookups.LifeSphereModel, "selectAllWithColor", async () => []);
        for (const model of [
            "ActivityTypeModel",
            "DayPeriodModel",
            "PeriodicityModel",
            "ActionTypeModel",
            "ThemeOrganizationModel",
        ]) {
            mock.method(Lookups[model], "selectActiveOptions", async () => []);
        }
        mock.method(Lookups.ActivityStatusModel, "selectActiveOptionsWithStyle", async () => [
            { id: 4, name: "Cancelado", visibility: 0, color_code: "#6c757d" },
            { id: 2, name: "Em andamento", visibility: 1, color_code: "#007bff" },
            { id: 1, name: "Pendente", visibility: 1, color_code: "#28a745" },
        ]);
    }

    it("filtro de status lista os status do cadastro e usa os visíveis como padrão", async () => {
        mockLookupsWithStatuses();
        mock.method(Activity, "countActivities", async () => 0);
        const select = mock.method(Activity, "selectActivities", async () => []);

        const res = await request(app).get("/cms-Activity-Q").expect(200);

        assert.equal(select.mock.calls[0].arguments[0].status, "visible");
        assert.match(res.text, /<option value="visible" selected>Visíveis por padrão<\/option>/);
        assert.match(res.text, /<option value="4" >\s*Cancelado\s*<\/option>/);
        assert.match(res.text, /<option value="2" >\s*Em andamento\s*<\/option>/);
        assert.match(res.text, /<option value="1" >\s*Pendente\s*<\/option>/);
        assert.doesNotMatch(res.text, /Ativas \(Padrão\)|Inativas \/ Ocultas/);
        assert.doesNotMatch(res.text, /Filtros aplicados/);
    });

    it("filtra por um status específico do cadastro", async () => {
        mockLookupsWithStatuses();
        mock.method(Activity, "countActivities", async () => 0);
        const select = mock.method(Activity, "selectActivities", async () => []);

        const res = await request(app).get("/cms-Activity-Q?status=2").expect(200);

        // O status vale só para o bloco Atividades Programadas (filtro do bloco)
        assert.equal(select.mock.calls[0].arguments[0].status, 2);
        assert.equal(select.mock.calls[1].arguments[0].status, "visible");
        assert.match(res.text, /<option value="2" selected>\s*Em andamento\s*<\/option>/);
        assert.match(
            res.text,
            /activity-block__filter activity-block__filter--active"\s+data-toggle="modal" data-target="#filterModal-programmed"/,
        );
        assert.match(
            res.text,
            /class="activity-block__clear" href="\/cms-Activity-Q">Limpar filtro<\/a>/,
        );
    });

    it("filtro separado por bloco: cada bloco filtra só a si e mantém os outros", async () => {
        mockLookupsWithStatuses();
        mock.method(Activity, "countActivities", async () => 0);
        const select = mock.method(Activity, "selectActivities", async () => []);

        const res = await request(app)
            .get("/cms-Activity-Q")
            .query({
                trafficLight: "ATRASADA",
                serviceSearch: "lâmpada",
                serviceThemeOrganization: "[Casa] Manutenção",
                shoppingStatus: "all",
            })
            .expect(200);

        const [programmed, service, shopping] = select.mock.calls.map((c) => c.arguments[0]);
        // Programadas: só o farol dele
        assert.equal(programmed.trafficLight, "ATRASADA");
        assert.equal(programmed.search, "");
        // Ordens de Serviço: busca e Organização por Tema próprias, sem farol
        assert.equal(service.search, "lâmpada");
        assert.equal(service.themeOrganization, "[Casa] Manutenção");
        assert.equal(service.trafficLight, undefined);
        assert.equal(service.status, "visible");
        // Lista de Compras: só o status dele
        assert.equal(shopping.status, null);
        assert.equal(shopping.search, "");

        // Pop-ups próprios: Programadas com farol e sem Tipo de Atividade; OS e Compras com
        // Organização por Tema e sem farol
        const modal = (key) =>
            res.text.match(new RegExp(`id="filterModal-${key}"[\\s\\S]*?</form>`))[0];
        assert.match(modal("programmed"), /name="trafficLight"/);
        assert.doesNotMatch(modal("programmed"), /name="activityType"/);
        assert.match(modal("service"), /name="serviceThemeOrganization"/);
        assert.doesNotMatch(modal("service"), /<select[^>]*name="\w*[tT]rafficLight"/);
        assert.match(modal("shopping"), /name="shoppingSearch"/);
        // Aplicar o filtro de um bloco mantém os filtros dos outros (campos ocultos)
        assert.match(
            modal("service"),
            /<input type="hidden" name="trafficLight" value="ATRASADA">/,
        );
        assert.match(modal("service"), /<input type="hidden" name="shoppingStatus" value="all">/);
        assert.doesNotMatch(modal("service"), /type="hidden" name="serviceSearch"/);
        // "Limpar filtro" de um bloco só limpa o dele
        const shoppingSection = res.text.match(
            /aria-labelledby="activityBlock-shopping">([\s\S]*?)<\/section>/,
        )[1];
        const clear = shoppingSection.match(
            /class="activity-block__clear" href="([^"]+)">Limpar filtro/,
        )[1];
        assert.equal(
            clear.replace(/&amp;/g, "&"),
            "/cms-Activity-Q?trafficLight=ATRASADA&serviceSearch=l%C3%A2mpada&serviceThemeOrganization=%5BCasa%5D+Manuten%C3%A7%C3%A3o",
        );
        // Sem filtro geral na barra superior
        assert.doesNotMatch(res.text, /data-target="#filterModal"/);
    });

    it("nova atividade vem com o registro 1 do cadastro de status como padrão", async () => {
        mockLookupsWithStatuses();

        const res = await request(app).get("/cms-Activity-C").expect(200);

        assert.match(res.text, /<option value="1" selected>\s*Pendente\s*<\/option>/);
        assert.doesNotMatch(res.text, /<option value="[234]" selected>/);
    });

    it("menu ⋮ dos registros: um botão só, com ícone e texto em cada opção", async () => {
        mock.method(Activity, "countActivities", async () => 1);
        mock.method(Activity, "selectActivities", async ({ activityTypeIn }) =>
            activityTypeIn
                ? []
                : [
                      {
                          id: 8,
                          life_sphere: "Profissão e Carreira",
                          description: "Reunião mensal",
                          activity_type: "Programada",
                          next_activity_date: "2026-10-20",
                          recurrence_rule: "FREQ=MONTHLY;BYMONTHDAY=20",
                          status: 1,
                      },
                  ],
        );

        const res = await request(app).get("/cms-Activity-Q").expect(200);
        const cell = res.text.match(/<td class="activity-daylist__actions">([\s\S]*?)<\/td>/)[1];

        // Um único botão de ações (⋮); as opções ficam no menu, ocultas até abrir
        assert.equal(cell.match(/<button[^>]*row-menu__toggle/g).length, 1);
        assert.match(cell, /aria-label="Ações da atividade Reunião mensal"[\s\S]*?fa-ellipsis-v/);
        assert.match(cell, /<div class="row-menu__list" role="menu" hidden>/);
        // Cada opção: ícone à esquerda e o texto da antiga dica
        const options = [
            ...cell.matchAll(
                /<i class="([^"]+)" aria-hidden="true"><\/i> ([^<]+?)\s*<\/(?:a|button)>/g,
            ),
        ].map((m) => `${m[1]} | ${m[2]}`);
        assert.deepEqual(options, [
            "fas fa-search | Visualizar atividade",
            "fas fa-pen | Editar atividade",
            "far fa-calendar-alt | Remarcar atividade",
            "fas fa-sync-alt | Status da atividade",
            "fas fa-check | Concluir ocorrência",
        ]);
        assert.doesNotMatch(cell, /class="row-actions"/);
    });

    it("exibe os botões Remarcar atividade e Status da atividade com seus pop-ups", async () => {
        mockLookupsWithStatuses();
        mock.method(Activity, "countActivities", async () => 1);
        mock.method(Activity, "selectActivities", async () => [
            {
                id: 5,
                life_sphere: "Profissão e Carreira",
                description: "Revisar contrato",
                activity_type: "Normal",
                next_activity_date: "2026-10-20",
                final_deadline: null,
                status: 2,
            },
        ]);

        const res = await request(app).get("/cms-Activity-Q?status=all").expect(200);

        assert.match(res.text, /data-target="#rescheduleModal"[\s\S]*?data-activity-id="5"/);
        assert.match(res.text, /data-next-date="2026-10-20"/);
        assert.match(res.text, /<\/i> Remarcar atividade\s*<\/button>/);
        assert.match(res.text, /data-target="#statusModal"[\s\S]*?data-status="2"/);
        assert.match(res.text, /<\/i> Status da atividade\s*<\/button>/);
        assert.match(res.text, /src="\/scripts\/row-menu.js"/);
        assert.match(res.text, /id="rescheduleModal"/);
        assert.match(res.text, /id="statusModal"/);
        assert.match(res.text, /name="returnTo" value="\/cms-Activity-Q\?status=all"/);
        assert.match(res.text, /src="\/scripts\/activity-quick-actions.js"/);
    });

    it("remarca a atividade (data e hora) e volta para a consulta mantendo os filtros", async () => {
        const update = mock.method(Activity, "updateNextActivitySchedule", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-R/5")
            .type("form")
            .send({
                next_activity_date: "2026-11-02",
                scheduled_time: "15:30",
                returnTo: "/cms-Activity-Q?status=all&page=2",
            })
            .expect(303);

        assert.deepEqual(update.mock.calls[0].arguments, [5, "2026-11-02", "15:30:00"]);
        assert.equal(res.headers.location, "/cms-Activity-Q?status=all&page=2&msg=rescheduled");

        // Hora em branco: a atividade fica sem horário
        await request(app)
            .post("/cms-Activity-R/5")
            .type("form")
            .send({ next_activity_date: "2026-11-03", scheduled_time: "" })
            .expect(303);
        assert.deepEqual(update.mock.calls[1].arguments, [5, "2026-11-03", null]);
    });

    it("não remarca com data ou hora inválida", async () => {
        const update = mock.method(Activity, "updateNextActivitySchedule", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-R/5")
            .type("form")
            .send({ next_activity_date: "02/11/2026" })
            .expect(303);
        assert.equal(res.headers.location, "/cms-Activity-Q?msg=invalidDate");

        await request(app)
            .post("/cms-Activity-R/5")
            .type("form")
            .send({ next_activity_date: "2026-11-02", scheduled_time: "25:00" })
            .expect(303);
        assert.equal(update.mock.callCount(), 0);
    });

    it("ignora destino de retorno externo (redirecionamento aberto)", async () => {
        mock.method(Activity, "updateNextActivitySchedule", async () => 1);

        for (const returnTo of ["https://exemplo.com/cms-Activity-Q", "//exemplo.com", "/outra"]) {
            const res = await request(app)
                .post("/cms-Activity-R/5")
                .type("form")
                .send({ next_activity_date: "2026-11-02", returnTo })
                .expect(303);
            assert.equal(res.headers.location, "/cms-Activity-Q?msg=rescheduled");
        }
    });

    it("altera o status da atividade para um status do cadastro", async () => {
        mockLookupsWithStatuses();
        const update = mock.method(Activity, "updateActivityStatus", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-S/5")
            .type("form")
            .send({ status: "4", returnTo: "/cms-Activity-Q" })
            .expect(303);

        assert.deepEqual(update.mock.calls[0].arguments, [5, 4]);
        assert.equal(res.headers.location, "/cms-Activity-Q?msg=statusChanged");
    });

    function mockStatusesWithCompleted() {
        mockLookupsWithStatuses();
        mock.method(Lookups.ActivityStatusModel, "selectActiveOptionsWithStyle", async () => [
            { id: 2, name: "Em andamento", visibility: 1, color_code: "#007bff" },
            { id: 3, name: "CONCLUÍDO", visibility: 0, color_code: "#6c757d" },
            { id: 1, name: "Pendente", visibility: 1, color_code: "#28a745" },
        ]);
    }

    it("menu ⋮ tem a opção Concluir atividade, exceto se já concluída ou recorrente", async () => {
        mockStatusesWithCompleted();
        mock.method(Activity, "countActivities", async () => 2);
        const base = {
            life_sphere: "Profissão e Carreira",
            activity_type: "Normal",
            next_activity_date: "2026-10-20",
            final_deadline: null,
        };
        mock.method(Activity, "selectActivities", async () => [
            { ...base, id: 5, description: "Revisar contrato", status: 2 },
            { ...base, id: 6, description: "Enviar relatório", status: 3 },
            {
                ...base,
                id: 7,
                description: "Pagar aluguel",
                status: 2,
                recurrence_rule: "FREQ=MONTHLY;BYMONTHDAY=20",
            },
        ]);

        const res = await request(app).get("/cms-Activity-Q?status=all").expect(200);

        assert.match(
            res.text,
            /data-target="#completeModal"\s*data-activity-id="5"[\s\S]*?data-status-name="Em andamento"/,
        );
        assert.doesNotMatch(res.text, /data-target="#completeModal"\s*data-activity-id="6"/);
        // Recorrente: só "Concluir ocorrência"
        assert.doesNotMatch(res.text, /data-target="#completeModal"\s*data-activity-id="7"/);
        assert.match(res.text, /data-target="#occurrenceModal"\s*data-activity-id="7"/);
        assert.doesNotMatch(res.text, /data-target="#occurrenceModal"\s*data-activity-id="5"/);
        assert.match(res.text, /<\/i> Concluir atividade\s*<\/button>/);
        assert.match(res.text, /id="completeModal"/);
        assert.match(
            res.text,
            /data-action-prefix="\/cms-Activity-S\/" data-action-suffix="\/concluir"/,
        );

        // Também na tela com todas as atividades
        const all = await request(app).get("/cms-Activity-L").expect(200);
        assert.match(all.text, /id="completeModal"/);
    });

    it("Concluir atividade grava o status Concluído do cadastro", async () => {
        mockStatusesWithCompleted();
        mock.method(Activity, "selectActivityById", async () => ({ id: 5, recurrence_rule: null }));
        const update = mock.method(Activity, "updateActivityStatus", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-S/5/concluir")
            .type("form")
            .send({ status: "1", returnTo: "/cms-Activity-Q?status=all" })
            .expect(303);

        // O status vem do cadastro (pelo nome), não do formulário
        assert.deepEqual(update.mock.calls[0].arguments, [5, 3]);
        assert.equal(res.headers.location, "/cms-Activity-Q?status=all&msg=completed");
    });

    it("Concluir atividade sem status Concluído no cadastro não altera nada", async () => {
        mockLookupsWithStatuses();
        mock.method(Activity, "selectActivityById", async () => ({ id: 5, recurrence_rule: null }));
        const update = mock.method(Activity, "updateActivityStatus", async () => 1);

        const res = await request(app).post("/cms-Activity-S/5/concluir").expect(303);
        assert.equal(update.mock.callCount(), 0);
        assert.equal(res.headers.location, "/cms-Activity-Q?msg=noCompletedStatus");

        // Sem o status no cadastro, o menu não mostra a opção
        mock.method(Activity, "countActivities", async () => 1);
        mock.method(Activity, "selectActivities", async () => [
            { id: 5, description: "Revisar", next_activity_date: "2026-10-20", status: 2 },
        ]);
        const list = await request(app).get("/cms-Activity-Q?status=all").expect(200);
        assert.doesNotMatch(list.text, /data-target="#completeModal"/);
    });

    it("retorna 404 ao concluir atividade inexistente", async () => {
        mockStatusesWithCompleted();
        mock.method(Activity, "selectActivityById", async () => null);
        const update = mock.method(Activity, "updateActivityStatus", async () => 0);
        await request(app).post("/cms-Activity-S/999/concluir").expect(404);
        assert.equal(update.mock.callCount(), 0);
    });

    it("Concluir atividade recusa atividade recorrente (só Concluir ocorrência)", async () => {
        mockStatusesWithCompleted();
        mock.method(Activity, "selectActivityById", async () => ({
            id: 7,
            recurrence_rule: "FREQ=MONTHLY;BYMONTHDAY=20",
        }));
        const update = mock.method(Activity, "updateActivityStatus", async () => 1);

        const res = await request(app).post("/cms-Activity-S/7/concluir").expect(303);
        assert.equal(update.mock.callCount(), 0);
        assert.equal(res.headers.location, "/cms-Activity-Q?msg=recurringComplete");
    });

    it("não altera o status para um status inexistente no cadastro", async () => {
        mockLookupsWithStatuses();
        const update = mock.method(Activity, "updateActivityStatus", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-S/5")
            .type("form")
            .send({ status: "99" })
            .expect(303);

        assert.equal(update.mock.callCount(), 0);
        assert.equal(res.headers.location, "/cms-Activity-Q?msg=invalidStatus");
    });

    it("retorna 404 ao remarcar atividade inexistente", async () => {
        mock.method(Activity, "updateNextActivitySchedule", async () => 0);
        await request(app)
            .post("/cms-Activity-R/999")
            .type("form")
            .send({ next_activity_date: "2026-11-02" })
            .expect(404);
    });

    it("renderiza a aba Calendário com o FullCalendar e o menu", async () => {
        mockLookupsWithStatuses();

        const res = await request(app).get("/cms-Calendar").expect(200);

        assert.match(res.text, /<a class="nav-link" href="\/cms-Calendar">Calendário<\/a>/);
        assert.match(res.text, /id="activityCalendar"\s+data-events-url="\/cms-Calendar\/events"/);
        assert.match(res.text, /fullcalendar@5\.11\.5\/main\.min\.js"\s+integrity="sha384-/);
        assert.match(res.text, /src="\/scripts\/activity-calendar.js"/);
    });

    it("no calendário, o término do evento é o horário de início + a duração", async () => {
        mockLookupsWithStatuses();
        mock.method(Activity, "selectActivitiesForCalendar", async () => [
            {
                id: 7,
                life_sphere: "Profissão e Carreira",
                description: "Reunião de 1h30",
                activity_type: "Prioridade",
                next_activity_date: "2026-10-20",
                scheduled_time: "09:00:00",
                duration_hours: "1.50", // MySQL devolve DECIMAL como texto
                status: 1,
            },
            {
                id: 8,
                life_sphere: "Profissão e Carreira",
                description: "Plantão noturno",
                activity_type: "Normal",
                next_activity_date: "2026-10-21",
                scheduled_time: "23:30:00",
                duration_hours: "2.00",
                status: 1,
            },
            {
                id: 9,
                life_sphere: "Profissão e Carreira",
                description: "Dia inteiro com duração",
                activity_type: "Normal",
                next_activity_date: "2026-10-22",
                scheduled_time: null,
                duration_hours: "3.00",
                status: 1,
            },
        ]);

        const res = await request(app)
            .get("/cms-Calendar/events")
            .query({ start: "2026-10-18", end: "2026-10-25" })
            .expect(200);

        const byId = Object.fromEntries(res.body.map((e) => [e.id, e]));
        assert.equal(byId["7"].start, "2026-10-20T09:00:00");
        assert.equal(byId["7"].end, "2026-10-20T10:30:00");
        // Passa da meia-noite: termina no dia seguinte
        assert.equal(byId["8"].end, "2026-10-22T01:30:00");
        // Sem horário: evento de dia inteiro, a duração não se aplica
        assert.equal(byId["9"].allDay, true);
        assert.equal("end" in byId["9"], false);
    });

    it("valida a duração em horas no formulário de atividade", async () => {
        const insert = mock.method(Activity, "insertActivity", async () => 1);
        const send = (duration_hours) =>
            request(app).post("/cms-Activity-C").type("form").send({
                life_sphere: "Profissão e Carreira",
                description: "Com duração",
                duration_hours,
                status: "1",
            });

        for (const invalid of ["0", "25", "1,3", "abc", "-1"]) {
            const res = await send(invalid).expect(422);
            assert.match(res.text, /id="duration_hours"/);
        }
        assert.equal(insert.mock.callCount(), 0);

        await send("0,75").expect(303);
        await send("").expect(303);
        assert.equal(insert.mock.calls[0].arguments[0].duration_hours, 0.75);
        assert.equal(insert.mock.calls[1].arguments[0].duration_hours, null);
    });

    it("formulário traz a notificação com antecedência com 15 minutos como padrão", async () => {
        const res = await request(app).get("/cms-Activity-C").expect(200);

        const select = res.text.match(
            /<select[^>]*id="notify_before_minutes"[\s\S]*?<\/select>/,
        )[0];
        const options = [...select.matchAll(/<option value="(\d+)"/g)].map((m) => Number(m[1]));
        assert.deepEqual(
            options,
            [0, 15, 30, 60, 120, 180, 240, 300, 1440, 2880, 4320, 5760, 7200],
        );
        assert.match(select, /<option value="15" selected>\s*15 minutos \(padrão\)/);
    });

    it("grava a antecedência escolhida e recusa valores fora da lista", async () => {
        const insert = mock.method(Activity, "insertActivity", async () => 1);
        const send = (notify_before_minutes) =>
            request(app).post("/cms-Activity-C").type("form").send({
                life_sphere: "Profissão e Carreira",
                description: "Com notificação",
                notify_before_minutes,
                status: "1",
            });

        const res = await send("45").expect(422);
        assert.match(res.text, /Selecione uma antecedência válida para a notificação\./);
        assert.equal(insert.mock.callCount(), 0);

        await send("1440").expect(303);
        assert.equal(insert.mock.calls[0].arguments[0].notify_before_minutes, 1440);
    });

    it("retorna os avisos das próximas atividades com início e antecedência", async () => {
        const select = mock.method(Activity, "selectUpcomingReminders", async () => [
            {
                id: 5,
                description: "Reunião <equipe>",
                next_activity_date: "2026-10-24",
                scheduled_time: "09:30:00",
                notify_before_minutes: 60,
            },
            {
                id: 6,
                description: "Dia inteiro",
                next_activity_date: new Date(2026, 9, 25),
                scheduled_time: null,
                notify_before_minutes: 1440,
            },
        ]);

        const res = await request(app)
            .get("/cms-Activity-N")
            .expect(200)
            .expect("Content-Type", /json/);

        // Busca de hoje até o limite da maior antecedência (5 dias) + 1
        const [from, to] = select.mock.calls[0].arguments;
        assert.equal((Date.parse(to) - Date.parse(from)) / 86400000, 6);
        // Opções de antecedência para o "Notificar novamente em" do pop-up
        assert.deepEqual(res.body.options[0], { minutes: 0, label: "Na hora da atividade" });
        assert.deepEqual(res.body.options[1], { minutes: 15, label: "15 minutos" });
        assert.equal(res.body.options.length, 13);
        assert.deepEqual(res.body.reminders, [
            {
                id: 5,
                title: "Reunião <equipe>",
                start: "2026-10-24T09:30:00",
                allDay: false,
                notifyBeforeMinutes: 60,
                url: "/cms-Activity-V/5",
            },
            {
                id: 6,
                title: "Dia inteiro",
                start: "2026-10-25T00:00:00",
                allDay: true,
                notifyBeforeMinutes: 1440,
                url: "/cms-Activity-V/6",
            },
        ]);
    });

    it("inclui o script de avisos nas páginas para quem vê atividades", async () => {
        mock.method(Activity, "countActivities", async () => 0);
        mock.method(Activity, "selectActivities", async () => []);
        const res = await request(app).get("/cms-Activity-Q").expect(200);
        assert.match(
            res.text,
            /src="\/scripts\/activity-reminders\.js" data-url="\/cms-Activity-N"\s+data-can-update="true"/,
        );
    });

    it('"Notificar novamente em" grava a nova antecedência da atividade', async () => {
        const update = mock.method(Activity, "updateNotifyBefore", async () => 1);

        const res = await request(app)
            .post("/cms-Activity-N/5")
            .send({ notify_before_minutes: 30 })
            .expect(200)
            .expect("Content-Type", /json/);

        assert.deepEqual(res.body, { ok: true, notifyBeforeMinutes: 30 });
        assert.deepEqual(update.mock.calls[0].arguments, [5, 30]);

        // "Na hora da atividade" (0 minutos antes)
        await request(app).post("/cms-Activity-N/5").send({ notify_before_minutes: 0 }).expect(200);
        assert.deepEqual(update.mock.calls[1].arguments, [5, 0]);
    });

    it('"Notificar novamente em" recusa antecedência fora da lista e atividade inexistente', async () => {
        const update = mock.method(Activity, "updateNotifyBefore", async () => 0);

        const invalid = await request(app)
            .post("/cms-Activity-N/5")
            .send({ notify_before_minutes: 45 })
            .expect(422);
        assert.equal(invalid.body.ok, false);
        assert.equal(update.mock.callCount(), 0);

        await request(app)
            .post("/cms-Activity-N/999")
            .send({ notify_before_minutes: 15 })
            .expect(404);
    });

    it("mostra o horário de término e a duração na visualização da atividade", async () => {
        mock.method(Activity, "selectActivityById", async () => ({
            id: 7,
            life_sphere: "Profissão e Carreira",
            description: "Reunião de 1h30",
            activity_type: "Prioridade",
            next_activity_date: "2026-10-20",
            final_deadline: null,
            day_period: null,
            scheduled_time: "09:00:00",
            duration_hours: "1.50",
            notify_before_minutes: 60,
            action_type: null,
            theme_organization: null,
            notes: null,
            status: 1,
            recurrence_rule: null,
        }));

        const res = await request(app).get("/cms-Activity-V/7/detalhes").expect(200);

        assert.match(res.text, /09:00 às 10:30/);
        assert.match(res.text, /1 hora antes/);
        assert.match(res.text, /· 1h30/);
    });

    it("retorna as atividades como eventos do calendário com a cor da esfera", async () => {
        mockLookupsWithStatuses();
        mock.method(Lookups.LifeSphereModel, "selectAllWithColor", async () => [
            { id: 1, name: "Profissão e Carreira", color_code: "#6f42c1" },
        ]);
        const select = mock.method(Activity, "selectActivitiesForCalendar", async () => [
            {
                id: 3,
                life_sphere: "Profissão e Carreira",
                description: "Reunião",
                activity_type: "Prioridade",
                next_activity_date: new Date(2026, 9, 20),
                scheduled_time: "14:30:00",
                status: 2,
            },
            {
                id: 4,
                life_sphere: "Sem cadastro",
                description: "Dia inteiro",
                activity_type: "Normal",
                next_activity_date: "2026-10-21",
                final_deadline: "2026-11-05",
                scheduled_time: null,
                status: 1,
            },
            {
                id: 6,
                life_sphere: "Profissão e Carreira",
                description: "Só o prazo no período",
                activity_type: "Normal",
                next_activity_date: "2026-12-01",
                final_deadline: new Date(2026, 9, 30),
                scheduled_time: null,
                status: 1,
            },
        ]);

        const res = await request(app)
            .get("/cms-Calendar/events")
            .query({ start: "2026-09-27T00:00:00-03:00", end: "2026-11-08T00:00:00-03:00" })
            .expect(200)
            .expect("Content-Type", /json/);

        assert.deepEqual(select.mock.calls[0].arguments[0], {
            start: "2026-09-27",
            end: "2026-11-08",
            status: "visible",
        });
        assert.deepEqual(res.body, [
            {
                id: "3",
                title: "Reunião",
                start: "2026-10-20T14:30:00",
                allDay: false,
                url: "/cms-Activity-V/3",
                editable: true,
                backgroundColor: "#6f42c1",
                borderColor: "#6f42c1",
                textColor: "#ffffff",
                extendedProps: {
                    activityId: 3,
                    lifeSphere: "Profissão e Carreira",
                    activityType: "Prioridade",
                    status: "Em andamento",
                    kind: "next",
                    recurrence: null,
                },
            },
            {
                id: "4",
                title: "Dia inteiro",
                start: "2026-10-21",
                allDay: true,
                url: "/cms-Activity-V/4",
                editable: true,
                extendedProps: {
                    activityId: 4,
                    lifeSphere: "Sem cadastro",
                    activityType: "Normal",
                    status: "Pendente",
                    kind: "next",
                    recurrence: null,
                },
            },
            {
                id: "deadline-4",
                title: "Prazo final: Dia inteiro",
                start: "2026-11-05",
                allDay: true,
                url: "/cms-Activity-V/4",
                editable: false,
                classNames: ["fc-event-deadline"],
                extendedProps: {
                    activityId: 4,
                    lifeSphere: "Sem cadastro",
                    activityType: "Normal",
                    status: "Pendente",
                    kind: "deadline",
                    recurrence: null,
                },
            },
            {
                id: "deadline-6",
                title: "Prazo final: Só o prazo no período",
                start: "2026-10-30",
                allDay: true,
                url: "/cms-Activity-V/6",
                editable: false,
                classNames: ["fc-event-deadline"],
                borderColor: "#6f42c1",
                extendedProps: {
                    activityId: 6,
                    lifeSphere: "Profissão e Carreira",
                    activityType: "Normal",
                    status: "Pendente",
                    kind: "deadline",
                    recurrence: null,
                },
            },
        ]);
    });

    it("filtra o calendário pelo status escolhido", async () => {
        mockLookupsWithStatuses();
        const select = mock.method(Activity, "selectActivitiesForCalendar", async () => []);
        const range = { start: "2026-10-01", end: "2026-11-01" };

        await request(app)
            .get("/cms-Calendar/events")
            .query({ ...range, status: "4" })
            .expect(200);
        await request(app)
            .get("/cms-Calendar/events")
            .query({ ...range, status: "all" })
            .expect(200);
        await request(app)
            .get("/cms-Calendar/events")
            .query({ ...range, status: "x" })
            .expect(200);

        assert.equal(select.mock.calls[0].arguments[0].status, 4);
        assert.equal(select.mock.calls[1].arguments[0].status, null);
        assert.equal(select.mock.calls[2].arguments[0].status, "visible");
    });

    it("renderiza o filtro de status e a legenda de prazo final no calendário", async () => {
        mockLookupsWithStatuses();

        const res = await request(app).get("/cms-Calendar").expect(200);

        assert.match(res.text, /id="calendarStatusFilter"/);
        assert.match(res.text, /<option value="visible" selected>Visíveis por padrão<\/option>/);
        assert.match(res.text, /<option value="4">Cancelado<\/option>/);
        assert.match(res.text, /Prazo final/);
        assert.match(res.text, /data-reschedule-url-prefix="\/cms-Calendar\/events\/"/);
    });

    it("remarca pelo calendário (arrastar) mantendo o horário quando não informado", async () => {
        const updateDate = mock.method(Activity, "updateNextActivityDate", async () => 1);
        const updateSchedule = mock.method(Activity, "updateNextActivitySchedule", async () => 1);

        await request(app)
            .post("/cms-Calendar/events/5/reschedule")
            .send({ next_activity_date: "2026-10-22" })
            .expect(200, { ok: true });
        await request(app)
            .post("/cms-Calendar/events/5/reschedule")
            .send({ next_activity_date: "2026-10-23", scheduled_time: "09:30" })
            .expect(200, { ok: true });

        assert.deepEqual(updateDate.mock.calls[0].arguments, [5, "2026-10-22"]);
        assert.deepEqual(updateSchedule.mock.calls[0].arguments, [5, "2026-10-23", "09:30"]);
    });

    it("recusa remarcação inválida pelo calendário", async () => {
        const updateDate = mock.method(Activity, "updateNextActivityDate", async () => 0);

        await request(app)
            .post("/cms-Calendar/events/5/reschedule")
            .send({ next_activity_date: "22/10/2026" })
            .expect(422);
        await request(app)
            .post("/cms-Calendar/events/5/reschedule")
            .send({ next_activity_date: "2026-10-22", scheduled_time: "25:00" })
            .expect(422);
        await request(app)
            .post("/cms-Calendar/events/999/reschedule")
            .send({ next_activity_date: "2026-10-22" })
            .expect(404);

        assert.equal(updateDate.mock.callCount(), 1);
    });

    it("rejeita intervalo inválido no calendário", async () => {
        const select = mock.method(Activity, "selectActivitiesForCalendar", async () => []);
        await request(app).get("/cms-Calendar/events").expect(400);
        await request(app)
            .get("/cms-Calendar/events")
            .query({ start: "2026-11-01", end: "2026-10-01" })
            .expect(400);
        await request(app)
            .get("/cms-Calendar/events")
            .query({ start: "2020-01-01", end: "2026-01-01" })
            .expect(400);
        assert.equal(select.mock.callCount(), 0);
    });

    it("retorna o fragmento da visualização para o pop-up, sem layout", async () => {
        mock.method(Activity, "selectActivityById", async () => ({
            id: 7,
            life_sphere: "Profissão e Carreira",
            description: "Revisar <contrato>",
            activity_type: "Prioridade",
            next_activity_date: "2026-10-20",
            final_deadline: null,
            day_period: null,
            scheduled_time: null,
            action_type: null,
            theme_organization: null,
            notes: "Linha 1\nLinha 2",
            status: 1,
            recurrence_rule: null,
        }));

        const res = await request(app).get("/cms-Activity-V/7/detalhes").expect(200);

        assert.doesNotMatch(res.text, /<html|<nav|<script/);
        assert.match(res.text, /data-activity-view-title="Atividade nº 7"/);
        assert.match(res.text, /Revisar &lt;contrato&gt;/); // valores escapados
        assert.match(res.text, /20\/10\/2026/);
        assert.match(res.text, /class="mb-0 activity-notes">Linha 1\nLinha 2</);
        assert.doesNotMatch(res.text, /style="/); // sem estilo inline (CSP)
    });

    it("retorna 404 no fragmento de atividade inexistente", async () => {
        mock.method(Activity, "selectActivityById", async () => null);
        await request(app).get("/cms-Activity-V/999/detalhes").expect(404);
    });

    it("consulta e calendário abrem a visualização em pop-up", async () => {
        mock.method(Activity, "countActivities", async () => 1);
        mock.method(Activity, "selectActivities", async ({ activityTypeIn }) =>
            activityTypeIn
                ? []
                : [
                      {
                          id: 7,
                          life_sphere: "Profissão e Carreira",
                          description: "Revisar contrato",
                          activity_type: "Normal",
                          next_activity_date: "2026-10-20",
                          final_deadline: null,
                          status: 1,
                      },
                  ],
        );

        const list = await request(app).get("/cms-Activity-Q?status=all").expect(200);
        assert.equal(list.text.match(/data-activity-view="7"/g).length, 2); // descrição + botão
        assert.match(list.text, /id="activityViewModal"/);
        assert.match(list.text, /src="\/scripts\/activity-view-modal.js"/);

        const calendar = await request(app).get("/cms-Calendar").expect(200);
        assert.match(calendar.text, /id="activityViewModal"/);
        assert.match(calendar.text, /src="\/scripts\/activity-view-modal.js"/);
    });

    it("consulta dividida em blocos: Programadas (2/3) e, à direita, OS e Compras", async () => {
        // Programada tem data; OS e Compras não têm (com data viram Programada)
        const row = (id, description, activity_type) => ({
            id,
            life_sphere: "Profissão e Carreira",
            description,
            activity_type,
            next_activity_date: activity_type === "Programada" ? "2026-10-20" : null,
            scheduled_time: activity_type === "Programada" ? "14:00:00" : null,
            final_deadline: null,
            theme_organization: "[Casa] Manutenção",
            status: 1,
        });
        mock.method(Activity, "countActivities", async ({ activityTypeIn }) =>
            activityTypeIn?.[0] === "Ordem de Serviço" ? 120 : 1,
        );
        mock.method(Activity, "selectActivities", async ({ activityTypeIn }) => {
            if (!activityTypeIn) return [row(1, "Reunião semanal", "Programada")];
            if (activityTypeIn[0] === "Ordem de Serviço")
                return [row(2, "Trocar lâmpada", "Ordem de Serviço")];
            return [row(3, "Mercado do mês", "Lista de Compras")];
        });

        const res = await request(app).get("/cms-Activity-Q?pageShopping=1").expect(200);

        // Layout: 7/12 à esquerda e 5/12 à direita; blocos com moldura e área de rolagem
        assert.match(
            res.text,
            /<div class="col-lg-7 activity-blocks__main">\s*<section class="activity-block" aria-labelledby="activityBlock-programmed">/,
        );
        assert.match(res.text, /<div class="col-lg-5 activity-blocks__side">/);
        assert.equal(res.text.match(/class="activity-block__body/g).length, 3);
        // Atividades Programadas: lista por dia, no visual da "Lista" do calendário
        assert.match(
            res.text,
            /<div class="activity-block__body activity-block__body--daylist">\s*<table class="activity-daylist">/,
        );
        // Títulos com ícone e a quantidade de cada bloco
        assert.match(
            res.text,
            /<i class="far fa-calendar-check activity-block__icon" aria-hidden="true"><\/i> Atividades Programadas <span class="activity-block__count">1<\/span>/,
        );
        assert.match(
            res.text,
            /<i class="fas fa-clipboard-list activity-block__icon" aria-hidden="true"><\/i> Atividades Pendentes <span class="activity-block__count">120<\/span>/,
        );
        assert.match(
            res.text,
            /<i class="fas fa-shopping-cart activity-block__icon" aria-hidden="true"><\/i> Lista de Compras <span class="activity-block__count">1<\/span>/,
        );
        // Cada atividade no seu bloco: tabela à esquerda, listas compactas à direita
        const section = (key) =>
            res.text.match(
                new RegExp(`aria-labelledby="activityBlock-${key}">([\\s\\S]*?)</section>`),
            )[1];
        assert.match(section("programmed"), /Reunião semanal/);
        assert.match(section("service"), /class="activity-compact__item[\s\S]*Trocar lâmpada/);
        assert.doesNotMatch(section("service"), /Reunião semanal|Mercado do mês/);
        // Blocos da direita: sem farol; nome com a Organização por tema abaixo e, em coluna
        // própria (centralizada no item), o status
        assert.match(
            section("shopping"),
            /Mercado do mês[\s\S]*<span class="activity-subtext" title="Organização por tema">[\s\S]*\[Casa\] Manutenção<\/span>\s*<\/div>[\s\S]*?<span class="badge activity-status-badge" title="Status"[^>]*>\s*Ativo\s*<\/span>/,
        );
        assert.doesNotMatch(section("service") + section("shopping"), /class="badge badge-/);
        // Programadas: sem a coluna Organização por tema
        assert.doesNotMatch(section("programmed"), /c-theme|Organização por tema/);
        // Paginação própria (120 OS em páginas de 50): o link mantém a página dos outros blocos
        assert.match(section("service"), /Página 1 de 3/);
        assert.match(section("service"), /href="\/cms-Activity-Q\?pageService=2"/);
    });

    it("Ordem de Serviço ou Lista de Compras com data passa a ser Programada", async () => {
        const insert = mock.method(Activity, "insertActivity", async () => 1);
        const send = (activity_type, next_activity_date) =>
            request(app).post("/cms-Activity-C").type("form").send({
                life_sphere: "Profissão e Carreira",
                description: "Teste de tipo",
                activity_type,
                next_activity_date,
                status: "1",
            });

        await send("Ordem de Serviço", "2026-10-30").expect(303);
        await send("Lista de Compras", "2026-10-30").expect(303);
        await send("Lista de Compras", "").expect(303);
        await send("Programada", "").expect(303);

        assert.deepEqual(
            insert.mock.calls.map(({ arguments: [data] }) => data.activity_type),
            ["Programada", "Programada", "Lista de Compras", "Programada"],
        );
    });

    it("exclui uma atividade com exclusão lógica", async () => {
        const del = mock.method(Activity, "deleteActivity", async () => 1);

        const res = await request(app).post("/cms-Activity-D/15").expect(303);

        assert.equal(res.headers.location, "/cms-Activity-Q?msg=deleted");
        assert.equal(del.mock.callCount(), 1);
        assert.equal(del.mock.calls[0].arguments[0], 15);
    });
});
