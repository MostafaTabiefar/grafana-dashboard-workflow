<div dir="rtl">

<div align="center">

# ورک‌فلوی امن ویرایش داشبورد Grafana

**داشبوردهای لایو Grafana را با اسکریپت یا هر ایجنت هوش مصنوعی ویرایش کنید، بدون اینکه خراب شوند: کد JavaScript پنل‌ها روی داده‌ی خالی تست می‌شود، همه‌ی کوئری‌های SQL اعتبارسنجی می‌شوند، یک نسخه‌ی `[PREVIEW]` ساخته می‌شود و فقط بعد از تأیید انسانی روی داشبورد اصلی می‌رود.**

[![Grafana](https://img.shields.io/badge/Grafana-HTTP%20API-F46800?logo=grafana&logoColor=white)](https://grafana.com/docs/grafana/latest/developers/http_api/dashboard/)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B%2C%20no%20dependencies-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![AGENTS.md](https://img.shields.io/badge/AGENTS.md-Claude%20%C2%B7%20Codex%20%C2%B7%20Gemini%20%C2%B7%20Cursor%20%C2%B7%20Copilot-6E56CF)](docs/working-with-ai.md)
[![Tests](https://img.shields.io/badge/tests-30%20passing-2EA44F)](tests/workflow.test.mjs)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[English](README.md) · **فارسی**

<img src="assets/social-preview.png" alt="ورک‌فلوی داشبورد Grafana: ساخت نسخه‌ی کاندید، چک کد پنل‌ها و SQL، ساخت داشبورد Preview، تأیید انسانی و Promote با کنترل نسخه" width="900">

</div>

---

## چرا این ورک‌فلو؟

ذخیره‌ی داشبورد لایو Grafana از طریق API ساده است و مشکل هم همین است. یک اسکریپت یا یک تغییر ایجنت هوش مصنوعی می‌تواند پنلی را که کل تیم هر روز نگاهش می‌کند خراب کند، یا تغییرات همکارتان را بی‌صدا پاک کند. این ریپو یک چرخه‌ی کوچک **Dashboards as Code** است که هر تغییر را امن می‌کند:

<div dir="ltr">

```
fetch/export ─► edit a copy ─► prepare ─► check ─────────► stage [PREVIEW] ─► human review ─► promote --approved
                                (local)    (panel JS on      (unique uid,                       (version guard,
                                            empty data +      hash-bound)                        backup first)
                                            SQL cases)
```

</div>

هیچ تغییری مستقیم روی داشبورد لایو ذخیره نمی‌شود. اگر بعد از آماده‌سازی، داشبورد لایو، فولدرش، نسخه‌ی Preview یا سرور Grafana تغییر کرده باشد، `promote` اجرا نمی‌شود تا تغییرات کسی از بین نرود.

## امکانات

| | امکان | توضیح |
|---|---|---|
| 🤖 | **سازگار با همه‌ی ابزارهای هوش مصنوعی** | یک فایل [`AGENTS.md`](AGENTS.md) برای Claude Code، OpenAI Codex / ChatGPT، Gemini CLI، Cursor و GitHub Copilot، به‌علاوه‌ی یک فایل یکپارچه برای اپ‌های چت |
| 📄 | **حالت فقط فایل** | ویرایش JSON خروجی داشبورد بدون دسترسی به سرور، اجرای چک‌های محلی و تحویل JSON قابل import |
| 🧩 | **چک آفلاین کد پنل‌ها** | کد `getOption` در Apache ECharts و `afterRender` در Business Text را روی داده‌ی نمونه، داده‌ی بدون ردیف و بدون فریم اجرا می‌کند (پنل‌های داخل Row هم چک می‌شوند) |
| 🧪 | **اعتبارسنجی SQL** | همه‌ی کوئری‌ها را برای چند حالت دقیق متغیر از طریق `/api/ds/query` اجرا می‌کند و زمان و تعداد ردیف را گزارش می‌دهد، بدون چاپ مقدار داده‌ها |
| 👀 | **Preview وابسته به Hash** | یک داشبورد `[PREVIEW]` با uid یکتا می‌سازد که به سرور، Organization، نسخه‌ی پایه و Hash کاندید گره خورده است و تفاوت‌ها را چاپ می‌کند |
| 🔒 | **کنترل نسخه** | `promote --approved` لایو و Preview را دوباره چک می‌کند، از لایو بکاپ می‌گیرد و با `overwrite: false` ذخیره می‌کند |
| 📸 | **اسکرین‌شات Headless** | با Chrome محلی و پروتکل DevTools از داشبورد عکس می‌گیرد |

## شروع سریع: تمرین آفلاین

<div dir="ltr">

```bash
cd grafana-dashboard-workflow   # after cloning this repository
node tools/workflow.mjs inspect examples/dashboard.example.json
node tools/workflow.mjs prepare examples/dashboard.example.json examples/edited.example.json "Demo: short unit"
node tools/workflow.mjs check examples/samples.example.json --offline
node tools/workflow.mjs status
node tools/export_candidate.mjs work/candidate.json work/dashboard.import.json
```

</div>

تنها پیش‌نیاز **Node.js 22 یا جدیدتر** است و هیچ پکیجی لازم نیست. نمونه‌ها ساختگی‌اند. فایل‌های خصوصی (`work/`، `backups/` و `.env`) در gitignore هستند.

## کار با سرور

**پیش‌نیاز ECharts:** اگر داشبورد از پلاگین `volkovlabs-echarts-panel` (Business Charts) استفاده کند، دستورهای آنلاین `check`، `stage` و `promote` نصب بودن آن را روی سرور مقصد بررسی می‌کنند. اگر موجود یا قابل بررسی نباشد، دستور متوقف می‌شود و راهنمای نصب نمایش داده می‌شود. برای بررسی زودتر، `node tools/workflow.mjs plugins work/edited.json` را اجرا کنید. در حالت آفلاین، وضعیت نصب بررسی‌نشده می‌ماند. [راهنمای نصب](docs/plugin-setup.md) شامل روش رابط کاربری، CLI و کانتینر است.

<div dir="ltr">

```bash
cp .env.example .env                                         # GRAFANA_URL, GRAFANA_TOKEN (service account)
node tools/workflow.mjs fetch my-dashboard-uid               # read-only -> work/base.json
cp work/base.json work/edited.json                           # edit the copy (by hand, script or AI agent)
node tools/workflow.mjs prepare work/base.json work/edited.json "Orders by hour: short unit"
node tools/workflow.mjs check work/samples.json --cases work/cases.json
node tools/workflow.mjs stage                                # prints the preview URL and the diff
node tools/workflow.mjs promote --approved                   # after a human approved that preview; or: discard
```

</div>

توکن باید از نوع **Service Account** باشد. برای خواندن و اعتبارسنجی کوئری‌ها دسترسی Viewer کافی است؛ برای Stage به دسترسی نوشتن روی فولدر Preview و برای Promote به دسترسی نوشتن روی داشبورد لایو نیاز است. دسترسی‌ها و بازیابی خطاها در [connected-workflow](docs/connected-workflow.md) و قالب نمونه‌ها و حالت‌های SQL در [validation](docs/validation.md) آمده است.

## استفاده با ابزارهای هوش مصنوعی

| ابزار | چه فایلی را می‌خواند |
|---|---|
| Claude Code | `CLAUDE.md` ← `AGENTS.md` و Skill در `.claude/skills/` |
| OpenAI Codex | `AGENTS.md` و Skill در `.agents/skills/` |
| Gemini CLI | `GEMINI.md` ← `AGENTS.md` |
| Cursor | `.cursor/rules/` ← `AGENTS.md` |
| GitHub Copilot | `.github/copilot-instructions.md` ← `AGENTS.md` |
| ChatGPT، Claude.ai، اپ Gemini، API و مدل‌های محلی | `ai/context-lite.md` یا `ai/context-full.md` به‌صورت فایل پیوست یا System Prompt |

همه‌ی ابزارها قانون‌های یکسانی می‌گیرند: هیچ‌وقت مستقیم روی لایو ننویس، اعتبارسنجی کن، Stage کن، منتظر تأیید بمان و بعد Promote کن. راه‌اندازی هر ابزار و نمونه‌ی درخواست در [working-with-ai](docs/working-with-ai.md) آمده است.

### نمونه‌ی درخواست برای ChatGPT یا اپ‌های چت دیگر

فایل `ai/context-full.md` را همراه export داشبورد (بدون اطلاعات محرمانه) پیوست کنید و بنویسید:

<div dir="ltr">

```text
این فایل دستورالعمل ورک‌فلوی داشبورد Grafana من است. از بخش AGENTS.md آن پیروی کن.
تغییر را روی یک کپی از export پیوست‌شده انجام بده، هر چکی که می‌توانی اجرا کن و هر چک
اجرانشده را pending بنویس. JSON ویرایش‌شده و فرمان‌های دقیق اجرای محلی را بده.
تغییر موردنظر: [توضیح تغییر]
```

</div>

اپ چت به Grafana شما دسترسی ندارد. `check`، `stage` و `promote` را خودتان روی سیستمی که `.env` دارد اجرا کنید. توکن یا فایل `.env` را هیچ‌وقت داخل چت نفرستید.

## قانون‌های امنیت

- **هیچ‌وقت مستقیم روی داشبورد لایو ذخیره نکنید.** آماده کنید، چک کنید، Stage کنید، لینک Preview را بفرستید، منتظر تأیید بمانید و بعد Promote کنید.
- **SQL را برای بیش از یک حالت تست کنید:** یک دوره‌ی باز، یک دوره‌ی بسته‌شده و یک فیلتر محدود.
- **کد پنل‌ها را روی داده‌ی خالی تست کنید.** شروع روز جدید، فیلتر خالی یا کوئری کند همه داده‌ی خالی برمی‌گردانند.
- **هیچ‌وقت از یک محافظ عبور نکنید.** اگر لایو تغییر کرده، دوباره Fetch کنید، تغییر را دوباره اعمال کنید و دوباره چک کنید.
- توکن را فقط در `.env` نگه دارید. پوشه‌های `work/` و `backups/` حاوی JSON واقعی داشبورد هستند و در gitignore قرار دارند.

## سؤال‌های متداول

### با کدام ابزارهای هوش مصنوعی کار می‌کند؟

با هر ابزاری که `AGENTS.md` را بخواند: OpenAI Codex، GitHub Copilot، Cursor، Gemini CLI (از طریق `GEMINI.md`) و Claude Code (از طریق `CLAUDE.md`). Claude Code و Codex یک Skill هم دارند. اپ‌های چت مثل ChatGPT، Claude.ai و Gemini همین دستورالعمل‌ها را به‌صورت یک فایل پیوست می‌گیرند.

### با کدام نسخه‌های Grafana کار می‌کند؟

با نسخه‌هایی که مدل کلاسیک داشبورد را از طریق `/api/dashboards/uid` و `/api/dashboards/db` و همچنین `/api/ds/query` ارائه می‌کنند. داشبوردهای Schema v2 و API جدید `/apis/` فعلاً پشتیبانی نمی‌شوند. اعتبارسنجی SQL برای دیتاسورس‌هایی است که از `rawSql` استفاده می‌کنند: SQL Server، PostgreSQL و MySQL.

### چه فرقی با سرور MCP گرافانا دارد؟

[سرور MCP گرافانا](https://github.com/grafana/mcp-grafana) به ایجنت اجازه می‌دهد Grafana را بخواند و کوئری بزند. این ریپو محافظ‌های لازم برای **نوشتن** را اضافه می‌کند: نسخه‌ی Preview، تأیید انسانی و کنترل نسخه. سرور MCP را با `--disable-write` اجرا کنید و همه‌ی تغییرات را از مسیر `tools/workflow.mjs` بفرستید.

### اگر وقتی تغییر من Stage شده کسی داشبورد را ویرایش کند چه می‌شود؟

`promote` داشبورد لایو، فولدر و Preview را با وضعیت زمان Stage مقایسه می‌کند و اگر چیزی تغییر کرده باشد متوقف می‌شود. نسخه‌ی جدید را Fetch کنید، تغییر را دوباره اعمال کنید و دوباره چک و Stage کنید.

## پروژه‌های مرتبط

- **Grafana ECharts Design Kit** (ریپوی هم‌خانواده): کارت KPI، روند تجمعی در برابر تارگت، Bullet و Donut با Business Text و Apache ECharts؛ پنل‌هایش را با `check_panels.mjs` همین ریپو چک کنید

## مشارکت

پیشنهاد، گزارش باگ و بهبود با کمال میل پذیرفته می‌شود. یک Issue باز کنید یا Pull Request بفرستید. قبل از ارسال تغییر، `node --test tests/*.test.mjs` را اجرا کنید.

## مجوز

این پروژه تحت [مجوز MIT](LICENSE) منتشر شده است.

</div>
