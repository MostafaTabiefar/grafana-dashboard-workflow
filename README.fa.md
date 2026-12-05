<div dir="rtl">

<div align="center">

# ورک‌فلوی امن ویرایش داشبورد Grafana

**داشبوردهای لایو Grafana را با اسکریپت یا ایجنت هوش مصنوعی ویرایش کنید، بدون اینکه خراب شوند: همه‌ی کوئری‌های SQL اعتبارسنجی می‌شوند، کد JavaScript پنل‌ها روی داده‌ی خالی تست می‌شود، یک نسخه‌ی `[PREVIEW]` ساخته می‌شود و فقط بعد از تأیید انسانی روی داشبورد اصلی می‌رود.**

[![Grafana](https://img.shields.io/badge/Grafana-HTTP%20API-F46800?logo=grafana&logoColor=white)](https://grafana.com/docs/grafana/latest/developers/http_api/dashboard/)
[![Python](https://img.shields.io/badge/Python-3.9%2B%20stdlib-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Claude Code skill](https://img.shields.io/badge/Claude%20Code-skill-D97757?logo=claude&logoColor=white)](.claude/skills/grafana-dashboard-workflow/SKILL.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[English](README.md) · **فارسی**

<img src="assets/social-preview.png" alt="ورک‌فلوی داشبورد Grafana: اسکریپت تغییر، اعتبارسنجی SQL، چک کد پنل‌ها، ساخت داشبورد Preview، تأیید انسانی و Promote با کنترل نسخه" width="900">

</div>

---

## چرا این ورک‌فلو؟

ذخیره‌ی داشبورد لایو Grafana از طریق API ساده است و مشکل هم همین است. یک اسکریپت یا یک تغییر ایجنت هوش مصنوعی می‌تواند پنلی را که کل تیم هر روز نگاهش می‌کند خراب کند، یا تغییرات همکارتان را بی‌صدا پاک کند. این ریپو یک چرخه‌ی کوچک **Dashboards as Code** است که هر تغییر را امن می‌کند:

<div dir="ltr">

```
change script ──► validate SQL ──► check panel JS ──► stage to [PREVIEW] ──► human looks ──► promote | discard
                  (/api/ds/query)   (offline, real +    (separate uid,                        (version guard,
                                     empty data)          diff printed)                         backup first)
```

</div>

هیچ تغییری مستقیم روی داشبورد لایو ذخیره نمی‌شود. اگر بعد از Stage کردن، کس دیگری داشبورد لایو را ذخیره کرده باشد، `promote` اجرا نمی‌شود تا تغییرات او از بین نرود.

## امکانات

| | امکان | توضیح |
|---|---|---|
| 🧪 | **اعتبارسنجی SQL** | همه‌ی کوئری‌های پنل‌ها را برای چند حالت متغیر (امروز، یک روز گذشته، یک فیلتر محدود) از طریق `/api/ds/query` اجرا می‌کند و خطا، زمان اجرا و تعداد ردیف را گزارش می‌دهد |
| 🧩 | **چک آفلاین کد پنل‌ها** | کد `getOption` در Apache ECharts و `afterRender` در Business Text را روی داده‌ی نمونه **و روی داده‌ی خالی** اجرا می‌کند و خطا، `undefined` و `NaN` در لیبل‌ها و فیلدهایی را که کوئری برنمی‌گرداند پیدا می‌کند |
| 👀 | **داشبورد Preview** | نسخه‌ی جدید را روی یک داشبورد جدا با عنوان `[PREVIEW]` می‌فرستد و تفاوت پنل‌ها، کوئری‌ها، تنظیمات و متغیرها را چاپ می‌کند |
| 🔒 | **کنترل نسخه** | `promote` اول از داشبورد لایو بکاپ می‌گیرد و اگر کسی بعد از Stage آن را ذخیره کرده باشد متوقف می‌شود |
| 📸 | **اسکرین‌شات Headless** | با Chrome محلی و پروتکل DevTools از داشبورد عکس می‌گیرد، بدون هیچ پکیج npm |
| 🤖 | **آماده برای ایجنت هوش مصنوعی** | یک Skill برای Claude Code که ایجنت را مجبور می‌کند همین چرخه را دنبال کند |

## ابزارها

| فایل | کاربرد |
|---|---|
| [`tools/grafana_api.py`](tools/grafana_api.py) | کلاینت ساده‌ی API فقط با کتابخانه‌ی استاندارد پایتون: `api()`، `get_dashboard()`، `run_sql()` |
| [`tools/preview.py`](tools/preview.py) | تابع `stage(dash, note)` برای اسکریپت‌ها و دستورهای `status`، `promote` و `discard` |
| [`tools/validate_sql.py`](tools/validate_sql.py) | اجرای همه‌ی `rawSql`ها برای چند حالت متغیر و گزارش خطا، زمان و تعداد ردیف |
| [`tools/check_panels.mjs`](tools/check_panels.mjs) | اجرای آفلاین کد پنل‌های ECharts و Business Text روی داده‌ی نمونه و داده‌ی خالی |
| [`tools/screenshot.mjs`](tools/screenshot.mjs) | اسکرین‌شات داشبورد با Chrome در حالت Headless، با امکان دیباگ شبکه و خطاهای JS |

## شروع سریع

<div dir="ltr">

```bash
cd grafana-dashboard-workflow   # after cloning this repository
cp .env.example .env      # fill GRAFANA_URL, GRAFANA_TOKEN, DASHBOARD_UID
```

</div>

توکن باید از نوع **Service Account** باشد. برای `validate_sql`، `check_panels` و `screenshot` نقش **Viewer** کافی است و نقش **Editor** را فقط روی فولدرهایی بدهید که در آن‌ها Stage و Promote می‌کنید.

پیش‌نیازها: Python 3.9 به بالا (فقط کتابخانه‌ی استاندارد) و Node 22 به بالا برای ابزارهای `.mjs`.

## یک اسکریپت تغییر

<div dir="ltr">

```python
# tools/my_change.py
import copy
from grafana_api import get_dashboard
from preview import stage, UID

live = get_dashboard(UID)["dashboard"]
dash = copy.deepcopy(live)
for p in dash["panels"]:
    if p["title"] == "Orders by hour":
        p["fieldConfig"]["defaults"]["unit"] = "short"
stage(dash, "Orders by hour: short unit")
```

```bash
python tools/my_change.py                               # pushes [PREVIEW] and prints the link and the diff
python tools/validate_sql.py staging/candidate.json cases.json
node tools/check_panels.mjs staging/candidate.json samples.json
python tools/preview.py promote                         # or: discard
```

</div>

نمونه‌ی ورودی‌ها: [`examples/cases.example.json`](examples/cases.example.json) (حالت‌های متغیر برای اعتبارسنجی SQL) و [`examples/samples.example.json`](examples/samples.example.json) (داده‌ی ساختگی برای چک کد پنل‌ها).

## قانون‌های امنیت

- **هیچ‌وقت مستقیم روی داشبورد لایو ذخیره نکنید.** Stage کنید، لینک Preview را بفرستید، منتظر تأیید بمانید و بعد Promote کنید.
- **SQL را برای بیش از یک حالت تست کنید:** امروز، یک روز گذشته و یک فیلتر محدود. خیلی از باگ‌ها فقط با فیلتر یا روی روزهای بسته‌شده دیده می‌شوند.
- **کد پنل‌ها را روی داده‌ی خالی تست کنید.** شروع روز جدید، فیلتر خالی یا کوئری کند همه داده‌ی خالی برمی‌گردانند.
- توکن را فقط در فایل `.env` نگه دارید که در gitignore است؛ نه در کد، نه در فایل‌های تنظیمات MCP که کامیت می‌شوند و نه در اسکرین‌شات.
- پوشه‌های `backups/` و `staging/` حاوی JSON واقعی داشبورد، کوئری‌ها و نام کاربرها هستند و به همین دلیل در gitignore قرار دارند.

## استفاده با Claude Code و ایجنت‌های دیگر

فایل [`SKILL.md`](.claude/skills/grafana-dashboard-workflow/SKILL.md) باعث می‌شود Claude دقیقاً همین چرخه را دنبال کند: هیچ‌وقت مستقیم روی لایو ننویسد، اعتبارسنجی و چک کند، Stage کند، منتظر تأیید بماند و بعد Promote کند. آن را کنار Skillهای رسمی Grafana و سرور MCP گرافانا (در حالت فقط‌خواندنی) استفاده کنید؛ [منابع](docs/references.md) را ببینید.

## سؤال‌های متداول

### با کدام نسخه‌های Grafana و کدام دیتاسورس‌ها کار می‌کند؟

با هر نسخه‌ای که API داشبورد (`/api/dashboards/uid` و `/api/dashboards/db`) و `/api/ds/query` را داشته باشد، یعنی Grafana 8 به بعد. اعتبارسنجی SQL با دیتاسورس‌هایی کار می‌کند که از `rawSql` استفاده می‌کنند: SQL Server، PostgreSQL و MySQL. Stage و Promote با هر دیتاسورسی کار می‌کنند.

### چه فرقی با سرور MCP گرافانا دارد؟

[سرور MCP گرافانا](https://github.com/grafana/mcp-grafana) به ایجنت اجازه می‌دهد Grafana را بخواند و کوئری بزند. این ریپو محافظ‌های لازم برای **نوشتن** را اضافه می‌کند: نسخه‌ی Preview، تأیید انسانی و کنترل نسخه قبل از رسیدن هر تغییر به داشبورد لایو. سرور MCP را با `--disable-write` اجرا کنید و همه‌ی تغییرات را از مسیر `stage()` و `promote` بفرستید.

### اگر وقتی تغییر من Stage شده کسی داشبورد را ویرایش کند چه می‌شود؟

`promote` نسخه‌ی فعلی داشبورد لایو را با نسخه‌ای که از آن Stage کرده‌اید مقایسه می‌کند. اگر فرق داشته باشند، متوقف می‌شود و نام آخرین ذخیره‌کننده را نشان می‌دهد. اسکریپت تغییر را روی نسخه‌ی جدید دوباره اجرا کنید.

### به Provisioning، Terraform یا Grizzly نیاز دارم؟

نه. آن ابزارها داشبوردها را از روی فایل‌های داخل ریپو مدیریت می‌کنند. این ورک‌فلو برای تیم‌هایی است که داشبوردها را در محیط Grafana ویرایش می‌کنند و می‌خواهند اسکریپت یا ایجنت هوش مصنوعی هم بتواند به‌صورت امن همان داشبوردها را تغییر دهد.

## پروژه‌های مرتبط

- **Grafana ECharts Design Kit** (ریپوی هم‌خانواده): کارت KPI، روند تجمعی در برابر تارگت، Bullet و Donut با Business Text و Apache ECharts؛ پنل‌هایش را با `check_panels.mjs` همین ریپو چک کنید

## مشارکت

پیشنهاد، گزارش باگ و بهبود با کمال میل پذیرفته می‌شود. یک Issue باز کنید یا Pull Request بفرستید.

## مجوز

این پروژه تحت [مجوز MIT](LICENSE) منتشر شده است.

</div>
