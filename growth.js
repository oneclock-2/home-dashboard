// ===================== 📏 키/몸무게 기록 & 성장 차트 =====================
// 의존: growth-data.js (GROWTH_REF, GROWTH_REF_COLS), Chart.js (index.html에서 CDN 로드)
// 구조: ① 기본 데이터/저장소 ② 성장 계산(LMS → z → 백분위) ③ 입력 위저드 ④ 기록 리스트 ⑤ 차트 모달
(function () {
    'use strict';

    // ---------- ① 설정 ----------
    const BIRTH = Date.UTC(2024, 2, 19);          // 쌍둥이 생일 2024-03-19
    const DAY_MS = 86400000;
    const MONTH_DAYS = 30.4375;                   // 365.25 / 12
    const SPAN_OPTIONS = [6, 12, 24, 36];         // 기준일 ± N개월 (사용자가 선택)
    const STORAGE_KEY = 'familyGrowthRecords';
    const PCTS = [1, 3, 5, 10, 15, 25, 50, 75, 85, 90, 95, 97, 99];
    const KEY_PCTS = [3, 15, 50, 85, 97];

    const KIDS = [
        { name: '윤우', sex: 1, icon: '👦', label: '남아', color: '#38BDF8', ref: '147,197,253', cls: 'yoonwoo', k: 'k-yoonwoo' },
        { name: '윤서', sex: 2, icon: '👧', label: '여아', color: '#F472B6', ref: '244,114,182', cls: 'yoonseo', k: 'k-yoonseo' }
    ];
    const METRICS = {
        height: { label: '키', icon: '📏', unit: 'cm', min: 30, max: 200, axis: '신장 (cm)', small: '작은', big: '큰' },
        weight: { label: '몸무게', icon: '⚖️', unit: 'kg', min: 1, max: 100, axis: '체중 (kg)', small: '가벼운', big: '무거운' }
    };
    const METRIC_ORDER = ['height', 'weight'];

    // 개발용 기본 입력값 [yymmdd, 항목, 윤우(아들), 윤서(딸)]
    const DEFAULT_SRC = [
        ['240420', 'weight', 3.6, 2.5],
        ['260426', 'weight', 12.3, 9.4],
        ['260829', 'weight', 12.7, 10],
        ['260919', 'weight', 12.9, 10.4],
        ['261025', 'weight', 13.4, 10.6],
        ['261207', 'weight', 13.9, 11],
        ['260110', 'height', 86, 80],
        ['260221', 'height', 87.5, 81],
        ['260321', 'height', 85, 80],
        ['260603', 'height', 87.5, 82.5],
        ['260614', 'height', 88, 83.5],
        ['260829', 'height', 90, 85],
        ['261207', 'height', 91.5, 86.5]
    ];

    // ---------- 상태 ----------
    let records = loadRecords();
    const ui = { view: 'split', metric: 'height', anchor: null, refMode: 'all', refTouched: false, span: 12 };   // span: 숫자(±개월) 또는 'all'(전체보기)
    const wiz = { step: 1, metric: null, values: { '윤우': '', '윤서': '' }, active: '윤우' };
    let charts = [];

    const $ = (id) => document.getElementById(id);
    const el = {};

    // ---------- 날짜 / 나이 ----------
    function pad2(n) { return String(n).padStart(2, '0'); }
    function todayStr() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
    function dateUTC(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }
    function addDays(s, n) { const t = new Date(dateUTC(s) + n * DAY_MS); return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()); }
    function ageMonths(s) { return (dateUTC(s) - BIRTH) / DAY_MS / MONTH_DAYS; }
    function dayDiff(a, b) { return Math.round((dateUTC(a) - dateUTC(b)) / DAY_MS); }
    function fmtDateKR(s) {
        const w = ['일', '월', '화', '수', '목', '금', '토'][new Date(dateUTC(s)).getUTCDay()];
        return s.replace(/-/g, '.') + ' (' + w + ')';
    }
    function fmtAgeTick(m) {
        m = Math.round(m);
        if (m < 24) return m + '개월';
        const y = Math.floor(m / 12), r = m % 12;
        return y + '세' + (r ? ' ' + r + '개월' : '');
    }
    function fmtAgeLong(m) {
        const r = Math.round(m);
        if (r < 24) return '만 ' + m.toFixed(1) + '개월';
        return '만 ' + Math.floor(r / 12) + '세 ' + (r % 12) + '개월';
    }

    // ---------- ① 저장소 ----------
    function recId(date, metric, person) { return date + '|' + metric + '|' + person; }
    function buildDefaults() {
        const list = [];
        DEFAULT_SRC.forEach(([yymmdd, metric, son, dau]) => {
            const date = '20' + yymmdd.slice(0, 2) + '-' + yymmdd.slice(2, 4) + '-' + yymmdd.slice(4, 6);
            list.push({ id: recId(date, metric, '윤우'), date, metric, person: '윤우', value: son });
            list.push({ id: recId(date, metric, '윤서'), date, metric, person: '윤서', value: dau });
        });
        return list;
    }
    function loadRecords() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) return parsed;
            }
        } catch (e) { /* 저장값이 깨졌으면 기본값으로 */ }
        const defaults = buildDefaults();
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults)); } catch (e) { }
        return defaults;
    }
    function saveRecords() {
        records.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); }
        catch (e) { alert('⚠️ 기기에 저장하지 못했어요. (시크릿 모드이거나 저장 공간이 부족할 수 있어요)'); }
        el.badge.textContent = records.length;
    }
    function kidOf(name) { return KIDS.find(k => k.name === name); }

    // ---------- ② 성장 계산 ----------
    const COL = {}; GROWTH_REF_COLS.forEach((c, i) => COL[c] = i);

    function refRows(metric, sex) { return GROWTH_REF[metric][sex]; }
    function refAt(metric, sex, mo, colIdx) {
        const rows = refRows(metric, sex);
        mo = Math.min(Math.max(mo, 0), rows.length - 1);
        const i = Math.floor(mo), f = mo - i;
        const a = rows[i][colIdx], b = rows[Math.min(i + 1, rows.length - 1)][colIdx];
        return a + (b - a) * f;
    }
    function zScore(metric, sex, mo, x) {
        const L = refAt(metric, sex, mo, 0), M = refAt(metric, sex, mo, 1), S = refAt(metric, sex, mo, 2);
        return Math.abs(L) < 1e-9 ? Math.log(x / M) / S : (Math.pow(x / M, L) - 1) / (L * S);
    }
    function normCdf(z) {   // Abramowitz-Stegun 7.1.26
        const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
        const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
        const erf = 1 - poly * Math.exp(-z * z / 2);
        return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
    }
    function evalRecord(rec) {
        const kid = kidOf(rec.person), mo = ageMonths(rec.date);
        const z = zScore(rec.metric, kid.sex, mo, rec.value);
        const p = normCdf(z) * 100;
        const median = refAt(rec.metric, kid.sex, mo, COL.p50);
        return { mo, z, p, median, level: levelOf(rec.metric, p) };
    }
    function levelOf(metric, p) {
        const m = METRICS[metric];
        if (p < 3) return { text: '3백분위 미만 · 많이 ' + m.small + ' 편', cls: 'lv-low2' };
        if (p < 15) return { text: m.small + ' 편 (3~15%)', cls: 'lv-low' };
        if (p <= 85) return { text: '평균 범위 (15~85%)', cls: 'lv-mid' };
        if (p <= 97) return { text: m.big + ' 편 (85~97%)', cls: 'lv-high' };
        return { text: '97백분위 초과 · 많이 ' + m.big + ' 편', cls: 'lv-high2' };
    }
    function fmtP(p) { return p < 0.1 ? '0.1 미만' : p > 99.9 ? '99.9 초과' : p.toFixed(1); }
    function fmtZ(z) { return (z >= 0 ? '+' : '') + z.toFixed(2); }
    function fmtVal(v) { return Number.isInteger(v) ? v.toFixed(1) : String(v); }

    // ---------- ③ 입력 위저드 ----------
    function wizardReset() {
        wiz.step = 1; wiz.metric = null; wiz.values = { '윤우': '', '윤서': '' }; wiz.active = '윤우';
        renderWizard();
    }
    function lastRecord(person, metric) {
        const list = records.filter(r => r.person === person && r.metric === metric);
        return list.length ? list[list.length - 1] : null;
    }
    function renderWizard() {
        const m = wiz.metric ? METRICS[wiz.metric] : null;
        if (wiz.step === 1) {
            el.wizard.innerHTML =
                '<div class="wizard-step-header"><div class="wizard-step-title">1단계: 기록할 항목 선택</div></div>' +
                '<div class="wizard-pills-container">' +
                METRIC_ORDER.map(k => '<button class="wizard-pill accent growth-pill-big" data-act="metric" data-v="' + k + '">' + METRICS[k].icon + ' ' + METRICS[k].label + ' (' + METRICS[k].unit + ')</button>').join('') +
                '</div>';
        } else if (wiz.step === 2) {
            const fields = KIDS.map(k => {
                const v = wiz.values[k.name];
                const prev = lastRecord(k.name, wiz.metric);
                return '<button class="growth-field ' + k.k + (wiz.active === k.name ? ' active' : '') + '" data-act="field" data-v="' + k.name + '">' +
                    '<span class="gf-name">' + k.icon + ' ' + k.name + '</span>' +
                    '<span class="gf-val">' + (v === '' ? '<span class="gf-empty">–</span>' : v) + '<small>' + m.unit + '</small></span>' +
                    '<span class="gf-prev">' + (prev ? '직전 ' + fmtVal(prev.value) + m.unit + ' (' + prev.date.slice(2).replace(/-/g, '.') + ')' : '직전 기록 없음') + '</span>' +
                    '</button>';
            }).join('');
            const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'back'];
            const pad = keys.map(k => '<button class="growth-key" data-act="key" data-v="' + k + '">' + (k === 'back' ? '⌫' : k) + '</button>').join('');
            const any = KIDS.some(k => wiz.values[k.name] !== '' && wiz.values[k.name] !== '.');
            el.wizard.innerHTML =
                '<div class="wizard-step-header"><div class="wizard-step-title">2단계: ' + m.icon + ' ' + m.label + ' 입력 <span style="color:#94A3B8;font-weight:600;font-size:12px">(비워 두면 그 아이는 기록 안 함)</span></div>' +
                '<button class="wizard-back-btn" data-act="back" data-v="1">⬅️ 뒤로</button></div>' +
                '<div class="growth-value-layout"><div class="growth-fields">' + fields + '</div><div class="growth-keypad">' + pad + '</div></div>' +
                '<button class="growth-next-btn" data-act="next"' + (any ? '' : ' disabled') + '>다음: 측정 날짜 선택 ▶</button>';
        } else {
            const summary = KIDS.filter(k => wiz.values[k.name] !== '').map(k => k.icon + ' ' + k.name + ' ' + wiz.values[k.name] + m.unit).join('  ·  ');
            const t = todayStr();
            el.wizard.innerHTML =
                '<div class="wizard-step-header"><div class="wizard-step-title">3단계: 측정 날짜 선택</div>' +
                '<button class="wizard-back-btn" data-act="back" data-v="2">⬅️ 뒤로</button></div>' +
                '<div class="growth-summary-line">' + m.icon + ' ' + m.label + ' — ' + summary + '</div>' +
                '<div class="wizard-pills-container">' +
                '<button class="wizard-pill accent growth-pill-big" data-act="save" data-v="' + t + '">⭐ 오늘(' + t.slice(5).replace('-', '/') + ') 기록하고 차트 보기</button>' +
                '</div>' +
                '<div class="growth-date-row">' +
                '<button class="wizard-pill" data-act="save" data-v="' + addDays(t, -1) + '">어제</button>' +
                '<button class="wizard-pill" data-act="save" data-v="' + addDays(t, -3) + '">3일 전</button>' +
                '<button class="wizard-pill" data-act="save" data-v="' + addDays(t, -7) + '">1주 전</button>' +
                '<input type="date" id="growthCustomDate" value="' + t + '" max="' + t + '">' +
                '<button class="wizard-pill" data-act="save-custom">직접 선택 기록</button>' +
                '</div>';
        }
    }
    function pressKey(k) {
        let s = wiz.values[wiz.active];
        if (k === 'back') s = s.slice(0, -1);
        else if (k === '.') { if (!s.includes('.')) s = (s === '' ? '0' : s) + '.'; }
        else {
            if (s.includes('.')) { if (s.split('.')[1].length >= 1) return; }
            else if (s.length >= 3) return;
            s = (s === '0') ? k : s + k;
        }
        wiz.values[wiz.active] = s;
        renderWizard();
    }
    function onWizardClick(e) {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const act = b.dataset.act, v = b.dataset.v;
        if (act === 'metric') { wiz.metric = v; wiz.step = 2; renderWizard(); }
        else if (act === 'back') { wiz.step = Number(v); renderWizard(); }
        else if (act === 'field') { wiz.active = v; renderWizard(); }
        else if (act === 'key') pressKey(v);
        else if (act === 'next') { wiz.step = 3; renderWizard(); }
        else if (act === 'save') saveWizard(v);
        else if (act === 'save-custom') { const inp = $('growthCustomDate'); if (inp && inp.value) saveWizard(inp.value); }
    }
    function onKeydown(e) {
        if (!el.panelBackdrop.classList.contains('active') || wiz.step !== 2) return;
        if (e.target && e.target.tagName === 'INPUT') return;
        if (/^[0-9.]$/.test(e.key)) { pressKey(e.key); e.preventDefault(); }
        else if (e.key === 'Backspace') { pressKey('back'); e.preventDefault(); }
        else if (e.key === 'Tab') { wiz.active = wiz.active === '윤우' ? '윤서' : '윤우'; renderWizard(); e.preventDefault(); }
        else if (e.key === 'Enter') {
            const other = KIDS.find(k => k.name !== wiz.active);
            if (wiz.values[other.name] === '') { wiz.active = other.name; renderWizard(); }
            else if (KIDS.some(k => wiz.values[k.name] !== '')) { wiz.step = 3; renderWizard(); }
        }
    }
    function saveWizard(dateStr) {
        const metric = wiz.metric, m = METRICS[metric];
        if (dateStr > todayStr()) { alert('미래 날짜는 기록할 수 없어요.'); return; }
        if (ageMonths(dateStr) < 0) { alert('생일(2024.03.19) 이전 날짜는 기록할 수 없어요.'); return; }
        const entries = [];
        for (const kid of KIDS) {
            const s = wiz.values[kid.name];
            if (s === '' || s === '.') continue;
            const v = parseFloat(s);
            if (!(v >= m.min && v <= m.max)) { alert(kid.name + '의 ' + m.label + ' 값(' + s + m.unit + ')이 올바른 범위(' + m.min + '~' + m.max + m.unit + ')가 아니에요.'); return; }
            entries.push({ kid, v });
        }
        if (!entries.length) { alert('값을 입력해 주세요.'); return; }
        for (const { kid, v } of entries) {
            const z = zScore(metric, kid.sex, ageMonths(dateStr), v);
            if (Math.abs(z) > 4 && !confirm(kid.name + ' ' + m.label + ' ' + v + m.unit + '은(는) 또래 평균과 차이가 매우 커요 (z=' + z.toFixed(1) + '). 이대로 저장할까요?')) return;
        }
        entries.forEach(({ kid, v }) => {
            const id = recId(dateStr, metric, kid.name);
            const rec = { id, date: dateStr, metric, person: kid.name, value: v };
            const i = records.findIndex(r => r.id === id);
            if (i >= 0) records[i] = rec; else records.push(rec);
        });
        saveRecords();
        ui.metric = metric; ui.anchor = dateStr;
        ui.view = entries.length === 2 ? 'split' : entries[0].kid.name;
        wizardReset(); renderList();
        openChart(true);
    }

    // ---------- ④ 기록 리스트 ----------
    function renderList() {
        const sorted = [...records].sort((a, b) => {
            if (a.date !== b.date) return a.date < b.date ? 1 : -1;
            const mi = METRIC_ORDER.indexOf(a.metric) - METRIC_ORDER.indexOf(b.metric);
            if (mi) return mi;
            return KIDS.findIndex(k => k.name === a.person) - KIDS.findIndex(k => k.name === b.person);
        });
        if (!sorted.length) { el.list.innerHTML = '<div class="growth-empty">아직 기록이 없어요. 위에서 키/몸무게를 입력해 보세요.</div>'; return; }
        let html = '', cur = '';
        sorted.forEach(r => {
            if (r.date !== cur) {
                cur = r.date;
                html += '<div class="log-date-group-header">📅 ' + fmtDateKR(cur) + ' · ' + fmtAgeLong(ageMonths(cur)) + '</div>';
            }
            const m = METRICS[r.metric], kid = kidOf(r.person), ev = evalRecord(r);
            const prev = records.filter(x => x.person === r.person && x.metric === r.metric && x.date < r.date).pop();
            let delta = '';
            if (prev) {
                const d = r.value - prev.value;
                delta = '<span class="growth-badge">직전 대비 ' + (d >= 0 ? '+' : '') + d.toFixed(1) + m.unit + ' (' + dayDiff(r.date, prev.date) + '일)</span>';
            }
            html += '<div class="log-item growth-item growth-' + r.metric + '">' +
                '<div class="log-item-left"><span class="log-time-badge">' + m.icon + ' ' + m.label + '</span>' +
                '<span class="person-badge ' + kid.cls + '">' + kid.icon + ' ' + kid.name + '</span></div>' +
                '<div class="log-item-center" data-act="open" data-id="' + r.id + '">' +
                '<div class="growth-value-text">' + fmtVal(r.value) + '<small>' + m.unit + '</small></div>' +
                '<div class="growth-badges"><span class="growth-badge">백분위 ' + fmtP(ev.p) + '%</span>' +
                '<span class="growth-badge ' + ev.level.cls + '">' + ev.level.text + '</span>' + delta + '</div></div>' +
                '<button class="growth-del-btn" data-act="del" data-id="' + r.id + '" title="삭제">✕</button></div>';
        });
        el.list.innerHTML = html;
    }
    function onListClick(e) {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const rec = records.find(r => r.id === b.dataset.id); if (!rec) return;
        if (b.dataset.act === 'del') {
            if (confirm(fmtDateKR(rec.date) + ' ' + rec.person + ' ' + METRICS[rec.metric].label + ' ' + rec.value + METRICS[rec.metric].unit + ' 기록을 삭제할까요?')) {
                records = records.filter(r => r.id !== rec.id); saveRecords(); renderList();
            }
        } else if (b.dataset.act === 'open') {
            ui.metric = rec.metric; ui.anchor = rec.date; openChart(true);
        }
    }

    // ---------- 패널 열기/닫기 ----------
    function openPanel() { el.panelBackdrop.classList.add('active'); wizardReset(); renderList(); }
    function closePanel() { el.panelBackdrop.classList.remove('active'); }
    function syncActionsVisibility() {   // 다른 패널이 열려 있으면 우측 하단 버튼 숨김
        const ids = ['logPanelBackdrop', 'reportModal', 'growthPanelBackdrop', 'growthChartModal'];
        const open = ids.some(id => { const n = $(id); return n && n.classList.contains('active'); });
        const wrap = $('bottomRightActions'); if (wrap) wrap.style.display = open ? 'none' : '';
    }

    // ---------- ⑤ 차트 ----------
    function datesFor(metric) {
        return [...new Set(records.filter(r => r.metric === metric).map(r => r.date))].sort();
    }
    function defaultAnchor() {
        const ds = datesFor(ui.metric);
        return ds.length ? ds[ds.length - 1] : todayStr();
    }
    function openChart(keepAnchor) {
        if (!keepAnchor || !ui.anchor) ui.anchor = defaultAnchor();
        el.chartModal.classList.add('active');
        refreshChart();
    }
    function closeChart() {
        el.chartModal.classList.remove('active');
        charts.forEach(c => c.destroy()); charts = [];
    }
    function effectiveRef() { return ui.refTouched ? ui.refMode : (ui.view === 'combined' ? 'key' : 'all'); }

    function renderControls() {
        const chip = (act, v, label, on) => '<button class="growth-chip' + (on ? ' on' : '') + '" data-act="' + act + '" data-v="' + v + '">' + label + '</button>';
        const ref = effectiveRef();
        el.controls.innerHTML =
            '<div class="growth-ctl-group"><span class="growth-ctl-label">항목</span>' +
            METRIC_ORDER.map(k => chip('metric', k, METRICS[k].icon + ' ' + METRICS[k].label, ui.metric === k)).join('') + '</div>' +
            '<div class="growth-ctl-group"><span class="growth-ctl-label">보기</span>' +
            KIDS.map(k => chip('view', k.name, k.icon + ' ' + k.name, ui.view === k.name)).join('') +
            chip('view', 'split', '◫ 나란히', ui.view === 'split') + chip('view', 'combined', '⧉ 합쳐서', ui.view === 'combined') + '</div>' +
            '<div class="growth-ctl-group"><span class="growth-ctl-label">범위</span>' +
            SPAN_OPTIONS.map(n => chip('span', n, '±' + n + '개월', ui.span === n)).join('') +
            chip('span', 'all', '🔭 전체보기', ui.span === 'all') + '</div>' +
            '<div class="growth-ctl-group"><span class="growth-ctl-label">기준선(백분위)</span>' +
            chip('ref', 'all', '전체 13선', ref === 'all') + chip('ref', 'key', '주요 5선', ref === 'key') + chip('ref', 'off', '숨김', ref === 'off') + '</div>' +
            '<div class="growth-ctl-group"><span class="growth-ctl-label">기준일</span>' +
            chip('prev', '', '◀', false) +
            '<span class="growth-anchor-label">' + fmtDateKR(ui.anchor) + ' · ' + fmtAgeLong(ageMonths(ui.anchor)) + (ui.span === 'all' ? ' · 전체 기간' : ' ±' + ui.span + '개월') + '</span>' +
            chip('next', '', '▶', false) + '</div>';
    }
    function onControlsClick(e) {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const act = b.dataset.act, v = b.dataset.v;
        if (act === 'metric') { ui.metric = v; const ds = datesFor(v); if (ds.length && !ds.includes(ui.anchor)) ui.anchor = ds.filter(d => d <= ui.anchor).pop() || ds[0]; }
        else if (act === 'view') ui.view = v;
        else if (act === 'span') ui.span = (v === 'all') ? 'all' : Number(v);
        else if (act === 'ref') { ui.refMode = v; ui.refTouched = true; }
        else if (act === 'prev' || act === 'next') {
            const ds = datesFor(ui.metric);
            const t = act === 'prev' ? ds.filter(d => d < ui.anchor).pop() : ds.find(d => d > ui.anchor);
            if (!t) return; ui.anchor = t;
        }
        refreshChart();
    }

    // 기준일의 기록 → 요약 카드
    function pickRecord(kid) {
        const list = records.filter(r => r.person === kid.name && r.metric === ui.metric);
        if (!list.length) return null;
        return list.reduce((best, r) => Math.abs(dayDiff(r.date, ui.anchor)) < Math.abs(dayDiff(best.date, ui.anchor)) ? r : best);
    }
    function bellSvg(z, color) {
        const W = 170, H = 50, pad = 6, base = H - 4, lim = 3.5;
        const xOf = v => pad + (v + lim) / (2 * lim) * (W - 2 * pad);
        const yOf = v => base - Math.exp(-v * v / 2) * (H - 14);
        const zc = Math.max(-lim, Math.min(lim, z));
        let curve = '', area = 'M' + xOf(-lim).toFixed(1) + ',' + base;
        for (let v = -lim; v <= lim + 1e-9; v += 0.1) {
            curve += (curve ? 'L' : 'M') + xOf(v).toFixed(1) + ',' + yOf(v).toFixed(1);
        }
        for (let v = -lim; v <= zc + 1e-9; v += 0.1) area += 'L' + xOf(v).toFixed(1) + ',' + yOf(v).toFixed(1);
        area += 'L' + xOf(zc).toFixed(1) + ',' + base + 'Z';
        return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
            '<line x1="' + xOf(-1.881) + '" x2="' + xOf(-1.881) + '" y1="6" y2="' + base + '" stroke="#475569" stroke-dasharray="2,3"/>' +
            '<line x1="' + xOf(1.881) + '" x2="' + xOf(1.881) + '" y1="6" y2="' + base + '" stroke="#475569" stroke-dasharray="2,3"/>' +
            '<path d="' + area + '" fill="' + color + '" fill-opacity="0.35"/>' +
            '<path d="' + curve + '" fill="none" stroke="#94A3B8" stroke-width="1.5"/>' +
            '<line x1="' + xOf(zc) + '" x2="' + xOf(zc) + '" y1="' + yOf(zc) + '" y2="' + base + '" stroke="' + color + '" stroke-width="2"/>' +
            '<circle cx="' + xOf(zc) + '" cy="' + yOf(zc) + '" r="4.5" fill="' + color + '" stroke="#fff" stroke-width="1.5"/>' +
            '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + base + '" y2="' + base + '" stroke="#475569"/></svg>';
    }
    function renderSummary() {
        const kids = (ui.view === 'split' || ui.view === 'combined') ? KIDS : [kidOf(ui.view)];
        const m = METRICS[ui.metric];
        el.summary.innerHTML = kids.map(kid => {
            const r = pickRecord(kid);
            if (!r) return '<div class="growth-card" style="--kc:' + kid.color + '"><div class="gc-main"><div class="gc-title">' + kid.icon + ' ' + kid.name + '</div><div class="gc-sub">' + m.label + ' 기록이 없어요.</div></div></div>';
            const ev = evalRecord(r), diff = r.value - ev.median;
            const nth = ev.p < 1 ? '1번째 이내' : '약 ' + Math.round(ev.p) + '번째';
            return '<div class="growth-card" style="--kc:' + kid.color + '"><div class="gc-main">' +
                '<div class="gc-title">' + kid.icon + ' ' + kid.name + ' · ' + m.label + ' (' + r.date.replace(/-/g, '.') + ', ' + fmtAgeLong(ev.mo) + ')</div>' +
                '<div class="gc-big">' + fmtVal(r.value) + '<small>' + m.unit + '</small> · 백분위 ' + fmtP(ev.p) + '%</div>' +
                '<div class="gc-level ' + ev.level.cls + '">' + ev.level.text + '</div>' +
                '<div class="gc-sub">또래 100명 중 ' + m.small + ' 쪽에서 ' + nth + ' · z=' + fmtZ(ev.z) + '<br>또래 중앙값 ' + ev.median.toFixed(1) + m.unit + ' 대비 ' + (diff >= 0 ? '+' : '') + diff.toFixed(1) + m.unit + '</div>' +
                '</div>' + bellSvg(ev.z, kid.color) + '</div>';
        }).join('');
    }

    function buildChart(canvas, kids, lo, hi, anchorMo, refMode, tickStep) {
        const m = METRICS[ui.metric];
        const datasets = [], bands = [], pctLabels = [];
        let ymin = Infinity, ymax = -Infinity;
        const mLo = Math.max(0, Math.floor(lo) - 1), mHi = Math.min(227, Math.ceil(hi) + 1);
        const take = (v) => { if (v < ymin) ymin = v; if (v > ymax) ymax = v; };

        kids.forEach(kid => {
            if (refMode === 'off') return;
            const rows = refRows(ui.metric, kid.sex);
            (refMode === 'all' ? PCTS : KEY_PCTS).forEach(p => {
                const ci = 3 + PCTS.indexOf(p);
                const pts = []; for (let mo = mLo; mo <= mHi; mo++) pts.push({ x: mo, y: rows[mo][ci] });
                const isMid = p === 50, isEdge = p === 3 || p === 97;
                const alpha = isMid ? 0.95 : isEdge ? 0.75 : 0.4;
                const color = 'rgba(' + kid.ref + ',' + alpha + ')';
                datasets.push({
                    kind: 'ref', label: kid.name + ' ' + p + '%', data: pts, order: 5,
                    borderColor: color, borderWidth: isMid ? 2.2 : isEdge ? 1.6 : 1, borderDash: isEdge ? [6, 4] : [],
                    pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0, tension: 0.25, fill: false
                });
                for (let mo = Math.ceil(lo); mo <= Math.floor(hi); mo++) take(rows[mo][ci]);
                take(refAt(ui.metric, kid.sex, lo, ci)); take(refAt(ui.metric, kid.sex, hi, ci));
                pctLabels.push({ text: p + '%', y: refAt(ui.metric, kid.sex, hi, ci), color: 'rgba(' + kid.ref + ',' + Math.max(alpha, 0.7) + ')' });
            });
            const i3 = 3 + PCTS.indexOf(3), i97 = 3 + PCTS.indexOf(97), pts = [];
            for (let mo = mLo; mo <= mHi; mo++) pts.push({ x: mo, lo: rows[mo][i3], hi: rows[mo][i97] });
            bands.push({ kid, pts });
        });

        let kidPointCount = 0;
        kids.forEach((kid, ki) => {
            const pts = records.filter(r => r.person === kid.name && r.metric === ui.metric)
                .map(r => ({ x: ageMonths(r.date), y: r.value, date: r.date, rec: r }))
                .filter(p => p.x >= lo - 1e-9 && p.x <= hi + 1e-9);
            kidPointCount += pts.length;
            pts.forEach(p => take(p.y));
            datasets.push({
                kind: 'kid', label: kid.icon + ' ' + kid.name, kid, data: pts, order: 0,
                borderColor: kid.color, backgroundColor: kid.color, borderWidth: 3.5, tension: 0.15,
                pointRadius: pts.map(p => p.date === ui.anchor ? 9 : 6), pointHoverRadius: 10, pointHitRadius: 14,
                pointBackgroundColor: kid.color, pointBorderWidth: 2.5,
                pointBorderColor: pts.map(p => p.date === ui.anchor ? '#FACC15' : '#fff'),
                labelDy: (kids.length === 2 && ki === 1) ? 20 : -12
            });
        });
        if (!isFinite(ymin)) return null;
        let pad = (ymax - ymin) * 0.05; if (pad < 0.5) pad = 0.5;
        let yLo = Math.floor(ymin - pad), yHi = Math.ceil(ymax + pad);
        if (yHi - yLo < 4) { yLo -= 2; yHi += 2; }

        const bandPlugin = {
            id: 'growthBand',
            beforeDatasetsDraw(chart) {
                const { ctx, chartArea: a, scales: { x, y } } = chart;
                ctx.save(); ctx.beginPath(); ctx.rect(a.left, a.top, a.right - a.left, a.bottom - a.top); ctx.clip();
                bands.forEach(b => {
                    ctx.beginPath();
                    b.pts.forEach((p, i) => { const px = x.getPixelForValue(p.x), py = y.getPixelForValue(p.hi); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
                    for (let i = b.pts.length - 1; i >= 0; i--) ctx.lineTo(x.getPixelForValue(b.pts[i].x), y.getPixelForValue(b.pts[i].lo));
                    ctx.closePath(); ctx.fillStyle = 'rgba(' + b.kid.ref + ',0.08)'; ctx.fill();
                });
                ctx.restore();
            }
        };
        const overlayPlugin = {
            id: 'growthOverlay',
            afterDatasetsDraw(chart) {
                const { ctx, chartArea: a, scales: { x, y } } = chart;
                ctx.save();
                // 기준일 세로선
                const ax = x.getPixelForValue(anchorMo);
                ctx.strokeStyle = 'rgba(250,204,21,0.55)'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.moveTo(ax, a.top); ctx.lineTo(ax, a.bottom); ctx.stroke(); ctx.setLineDash([]);
                ctx.fillStyle = '#FACC15'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
                ctx.fillText('기준일', ax, a.top + 3);
                // 백분위 라벨 (오른쪽 끝, 겹침 방지)
                const items = pctLabels.map(l => ({ y: y.getPixelForValue(l.y), text: l.text, color: l.color })).sort((p, q) => p.y - q.y);
                for (let i = 1; i < items.length; i++) if (items[i].y - items[i - 1].y < 11) items[i].y = items[i - 1].y + 11;
                ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
                items.forEach(it => { ctx.fillStyle = it.color; ctx.fillText(it.text, a.right + 5, it.y); });
                // 아이 측정값 라벨
                chart.data.datasets.forEach((ds, i) => {
                    if (ds.kind !== 'kid') return;
                    chart.getDatasetMeta(i).data.forEach((pt, j) => {
                        const t = fmtVal(ds.data[j].y);
                        ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                        ctx.lineWidth = 3; ctx.strokeStyle = '#0F172A'; ctx.strokeText(t, pt.x, pt.y + ds.labelDy);
                        ctx.fillStyle = ds.kid.color; ctx.fillText(t, pt.x, pt.y + ds.labelDy);
                    });
                });
                ctx.restore();
            }
        };

        const chart = new Chart(canvas, {
            type: 'line',
            data: { datasets },
            options: {
                responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
                layout: { padding: { right: 34, top: 4 } },
                interaction: { mode: 'nearest', intersect: true },
                scales: {
                    x: {
                        type: 'linear', min: lo, max: hi,
                        afterBuildTicks(scale) {
                            const t = []; for (let v = Math.ceil(lo / tickStep) * tickStep; v <= hi; v += tickStep) t.push({ value: v }); scale.ticks = t;
                        },
                        ticks: { color: '#CBD5E1', callback: (v) => fmtAgeTick(v) },
                        grid: { color: 'rgba(255,255,255,0.07)' }
                    },
                    y: {
                        min: yLo, max: yHi,
                        title: { display: true, text: m.axis, color: '#94A3B8' },
                        ticks: { color: '#CBD5E1' },
                        grid: { color: 'rgba(255,255,255,0.07)' }
                    }
                },
                plugins: {
                    legend: {
                        position: 'top',
                        labels: { color: '#F1F5F9', usePointStyle: true, filter: (item, data) => data.datasets[item.datasetIndex].kind === 'kid' }
                    },
                    tooltip: {
                        filter: (item) => item.dataset.kind === 'kid',
                        callbacks: {
                            title: (items) => { const p = items[0].raw; return fmtDateKR(p.date) + ' · ' + fmtAgeLong(p.x); },
                            label: (item) => {
                                const p = item.raw, ev = evalRecord(p.rec);
                                return [item.dataset.kid.name + ' ' + fmtVal(p.y) + m.unit,
                                    '백분위 ' + fmtP(ev.p) + '% (z=' + fmtZ(ev.z) + ')', ev.level.text];
                            }
                        }
                    }
                }
            },
            plugins: [bandPlugin, overlayPlugin]
        });
        chart._kidPoints = kidPointCount;
        return chart;
    }

    function renderCharts() {
        charts.forEach(c => c.destroy()); charts = [];
        if (typeof Chart === 'undefined') { el.charts.innerHTML = '<div class="growth-empty">차트 라이브러리(Chart.js)를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</div>'; return; }
        const anchorMo = ageMonths(ui.anchor), maxMo = GROWTH_REF.height[1].length - 1;
        let lo, hi;
        if (ui.span === 'all') {   // 입력된 모든 기록(해당 항목)이 보이는 범위
            const ages = records.filter(r => r.metric === ui.metric).map(r => ageMonths(r.date));
            if (!ages.length) ages.push(anchorMo);
            lo = Math.max(0, Math.min(...ages) - 1); hi = Math.min(maxMo, Math.max(...ages) + 1);
            if (hi - lo < 6) { lo = Math.max(0, lo - 3); hi = Math.min(maxMo, hi + 3); }
        } else {
            lo = Math.max(0, anchorMo - ui.span); hi = Math.min(maxMo, anchorMo + ui.span);
        }
        const range = hi - lo, tickStep = range <= 30 ? 3 : range <= 60 ? 6 : 12;
        const groups = ui.view === 'split' ? [[KIDS[0]], [KIDS[1]]] : ui.view === 'combined' ? [[KIDS[0], KIDS[1]]] : [[kidOf(ui.view)]];
        el.charts.style.setProperty('--cols', groups.length);
        el.charts.innerHTML = groups.map((g, i) => {
            const title = g.length === 2 ? '👦 윤우 + 👧 윤서 (합쳐서 · 각자 성별 기준표)' : g[0].icon + ' ' + g[0].name + ' (' + g[0].label + ' 기준표)';
            return '<div class="growth-chart-box"><div class="growth-chart-title">' + title + '</div><div class="growth-canvas-wrap"><canvas id="growthCanvas' + i + '"></canvas></div></div>';
        }).join('');
        const ref = effectiveRef();
        groups.forEach((g, i) => {
            const c = buildChart($('growthCanvas' + i), g, lo, hi, anchorMo, ref, tickStep);
            if (c) charts.push(c);
        });
    }
    function refreshChart() { renderControls(); renderSummary(); renderCharts(); }

    // ---------- 초기화 ----------
    function init() {
        el.badge = $('growthTriggerBadge'); el.panelBackdrop = $('growthPanelBackdrop');
        el.wizard = $('growthWizardArea'); el.list = $('growthListArea');
        el.chartModal = $('growthChartModal'); el.controls = $('growthControls');
        el.summary = $('growthSummary'); el.charts = $('growthCharts');
        if (!el.badge || !el.panelBackdrop || !el.chartModal) return;

        el.badge.textContent = records.length;
        $('growthTriggerBtn').addEventListener('click', openPanel);
        $('growthHideBtn').addEventListener('click', closePanel);
        el.panelBackdrop.addEventListener('click', (e) => { if (e.target === el.panelBackdrop) closePanel(); });
        $('growthChartBtn').addEventListener('click', () => openChart(false));
        $('growthChartCloseBtn').addEventListener('click', closeChart);
        el.chartModal.addEventListener('click', (e) => { if (e.target === el.chartModal) closeChart(); });
        el.wizard.addEventListener('click', onWizardClick);
        el.list.addEventListener('click', onListClick);
        el.controls.addEventListener('click', onControlsClick);
        document.addEventListener('keydown', onKeydown);
        // 같은 기기의 다른 창/탭에서 바뀐 값을 반영 (항상 최신값 유지)
        window.addEventListener('storage', (e) => {
            if (e.key !== STORAGE_KEY) return;
            try { records = e.newValue ? JSON.parse(e.newValue) : []; } catch (err) { return; }
            el.badge.textContent = records.length;
            if (el.panelBackdrop.classList.contains('active')) renderList();
            if (el.chartModal.classList.contains('active')) refreshChart();
        });
        // 브라우저가 저장 공간 부족 시 임의로 지우지 않도록 영구 저장 요청
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
        $('growthTotalDeleteBtn').addEventListener('click', () => {
            if (confirm('키/몸무게 기록을 전부 삭제할까요? (되돌릴 수 없어요)')) { records = []; saveRecords(); renderList(); }
        });
        $('growthRestoreBtn').addEventListener('click', () => {
            if (confirm('입력한 기록을 지우고 기본 데이터(개발용 초기값)로 되돌릴까요?')) { records = buildDefaults(); saveRecords(); renderList(); }
        });

        // 다른 패널(체온로그/리포트/키·몸무게)이 열리면 우측 하단 버튼 숨김
        const mo = new MutationObserver(syncActionsVisibility);
        ['logPanelBackdrop', 'reportModal', 'growthPanelBackdrop', 'growthChartModal'].forEach(id => {
            const n = $(id); if (n) mo.observe(n, { attributes: true, attributeFilter: ['class'] });
        });
        // reportModal 이 나중에 만들어질 수 있으므로 body 의 자식 추가도 감시
        new MutationObserver(() => {
            const n = $('reportModal'); if (n && !n._growthObserved) { n._growthObserved = true; mo.observe(n, { attributes: true, attributeFilter: ['class'] }); }
        }).observe(document.body, { childList: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

    // 테스트/디버깅용
    window.__growth = { evalRecord, zScore, normCdf, ageMonths, get records() { return records; } };
})();
