"""Create/update the factory dashboard. Keep the deployment state outside git."""

import json
import os
from pathlib import Path
import uuid
import requests

state = Path(os.environ["MB_STATE"])
cfg = json.loads(state.read_text())
s = requests.Session()
s.headers["X-API-Key"] = os.environ["MB_API_KEY"]
url = os.environ["MB_URL"].rstrip("/") + "/api/"


def api(path, data, method="POST"):
    r = s.request(method, url + path, json=data, timeout=60)
    if not r.ok:
        print(path, r.status_code, r.text[:500])
        r.raise_for_status()
    return r.json()


params = []
for key, label, choices in [
    ("grain", "Группировка", ["Неделя", "День", "Месяц", "Весь период"]),
    ("start", "С даты", None),
    ("end", "По дату", None),
    ("category", "Тип ролика", ["Обучающий", "Маркетинговый"]),
    ("fmt", "Формат", ["9:16", "16:9"]),
]:
    p = dict(
        id=key,
        name=label,
        slug=key,
        type="string/=" if choices else "date/single",
        sectionId="string" if choices else "date",
        isMultiSelect=False,
    )
    if choices:
        p.update(
            values_source_type="static-list",
            values_source_config={"values": [[v] for v in choices]},
        )
    if key == "grain":
        p.update(default=["Неделя"], required=True)
    params.append(p)

bucket = """case {{grain}} when 'День' then to_char(day,'YYYY-MM-DD')
when 'Месяц' then to_char(day,'YYYY-MM') when 'Весь период' then 'Весь период'
else to_char(date_trunc('week',day),'YYYY-MM-DD') end"""
source = """ from factory_hw3.production where
[[day >= {{start}}::date and ]] [[day <= {{end}}::date and ]]
[[category = {{category}} and ]] [[fmt = {{fmt}} and ]] """
cards = []


def card(key, title, row, col, w, h, sql="", display="table", settings=None):
    item = dict(
        id=-len(cards) - 1,
        row=row,
        col=col,
        size_x=w,
        size_y=h,
        parameter_mappings=[],
        visualization_settings={},
    )
    if not sql:
        item.update(
            card_id=None,
            visualization_settings={
                "virtual_card": {
                    "name": None,
                    "display": "text",
                    "visualization_settings": {},
                    "dataset_query": {},
                    "archived": False,
                },
                "text": title,
            },
        )
    else:
        tags = {}
        for p in params:
            k = p["id"]
            if "{{" + k + "}}" not in sql:
                continue
            tags[k] = {
                "name": k,
                "display-name": p["name"],
                "type": "date" if k in ("start", "end") else "text",
                "id": str(uuid.uuid5(uuid.NAMESPACE_URL, "factory/" + k)),
            }
            if k == "grain":
                tags[k].update(default="Неделя", required=True)
        query = {
            "database": cfg.get("database", 3),
            "type": "native",
            "native": {"query": sql, "template-tags": tags},
        }
        payload = dict(
            name=title,
            collection_id=cfg["c"],
            dataset_query=query,
            display=display,
            visualization_settings=settings or {},
        )
        if key in cfg["cards"]:
            cid = cfg["cards"][key]
            api("card/" + str(cid), payload, "PUT")
        else:
            cid = api("card", payload)["id"]
            cfg["cards"][key] = cid
            state.write_text(json.dumps(cfg))
        item["card_id"] = cid
        item["parameter_mappings"] = [
            dict(parameter_id=k, card_id=cid, target=["variable", ["template-tag", k]])
            for k in tags
        ]
    cards.append(item)


def metric(key, title, row, col, expr, scope, unit=""):
    card(
        key,
        title,
        row,
        col,
        6,
        3,
        "select " + expr + source + scope,
        "scalar",
        {"scalar.suffix": unit, "scalar.decimals": 0 if not unit else 2},
    )


money = "kind <> 'video'"
video = "kind='video'"
repair = "kind in ('voice','visual','again')"
edits = "sum(case when " + repair + " then rub else 0 end)"
qa = "kind in ('first','again')"
card(
    "",
    "## 01   Расходы на генерацию\nПо дате операции, включая удалённые ролики. Суммы в рублях. Неделя начинается в понедельник. Итоги охватывают выбранные даты, в таблицах и графиках действует группировка.",
    0,
    0,
    18,
    2,
)
metric("cost", "Всего потрачено", 2, 0, "sum(rub)", money, " ₽")
metric("edits", "На правки", 2, 6, edits, money, " ₽")
metric(
    "share",
    "Доля правок в расходах",
    2,
    12,
    "100*" + edits + "/nullif(sum(rub),0)",
    money,
    " %",
)


def grouped(fields, scope):
    return (
        "select "
        + bucket
        + ' as "Период", '
        + fields
        + source
        + scope
        + " group by 1 order by 1"
    )


def graph(dim, metrics, colors):
    return {
        "graph.dimensions": [dim],
        "graph.metrics": metrics,
        "graph.colors": colors,
        "graph.show_values": True,
    }


card(
    "spend",
    "Динамика расходов, ₽",
    5,
    0,
    11,
    6,
    grouped('round(sum(rub),2) "Всего",round(' + edits + ',2) "Правки"', money),
    "bar",
    graph("Период", ["Всего", "Правки"], ["#509EE3", "#F9CF48"]),
)
labels = """case kind when 'visual' then 'Сцены' when 'voice' then 'Озвучка' when 'again' then 'Перепроверка' end"""
card(
    "pie",
    "Распределение затрат на правки",
    5,
    11,
    7,
    6,
    "select "
    + labels
    + ' "Операция",sum(rub) "Рубли"'
    + source
    + repair
    + " group by 1 order by 2 desc",
    "pie",
    {"pie.dimension": "Операция", "pie.metric": "Рубли", "pie.slice_threshold": 0},
)
card(
    "breakdown",
    "Стоимость и доли по видам правок",
    11,
    0,
    18,
    5,
    "with t as ("
    + grouped(labels + """ as op, sum(rub) as r""", money).replace(
        "group by 1", "group by 1,2"
    )
    + """), a as (select *,sum(r) over(partition by "Период") as total,sum(r) filter(where op is not null) over(partition by "Период") as edits from t)
select "Период",op "Правка",round(r,2) "Расход, ₽",round(100*r/nullif(total,0),2) "% всех расходов",round(100*r/nullif(edits,0),2) "% затрат на правки" from a where op is not null order by 1,3 desc""",
)
card(
    "",
    "## 02   Проверка кадров\nПервый вызов на сцену и все последующие. Сумма времени модели включает параллельную работу. Очередь и исправление кода исключены.",
    16,
    0,
    18,
    2,
)
metric("count", "Повторных проверок", 18, 0, "sum(calls)", "kind='again'")
metric("price", "Расход на перепроверку", 18, 6, "sum(rub)", "kind='again'", " ₽")
metric(
    "duration",
    "Суммарное время перепроверок",
    18,
    12,
    "sum(ms)/1000.0",
    "kind='again'",
    " с",
)
card(
    "qa",
    "Первые и повторные проверки по периоду",
    21,
    0,
    18,
    5,
    grouped(
        """case kind when 'first' then 'Первая' else 'Повторная' end "Проверка",
sum(calls) "Вызовы",round(sum(rub),2) "Рубли", round(sum(rub)/nullif(sum(calls),0),2) "₽ / вызов",
round(sum(ms)/1000.0,2) "Всего, с",round(sum(ms)/1000.0/nullif(sum(timed),0),2) "Среднее, с" """,
        qa,
    ).replace("group by 1 order by 1", "group by 1,2 order by 1,2"),
)
card(
    "",
    "## 03   Производство и качество\nПо дате создания карточки. Только неудалённые задания старше суток. Цели — выпуск за сутки ≥ 75%, медиана ≤ 12 ч, затраты ≤ 600 ₽ на выпуск. Пустое значение означает нехватку данных.",
    26,
    0,
    18,
    2,
)
median = "(percentile_cont(0.5) within group(order by hours))::numeric"
sla = "100.0*count(*) filter(where hours<=24)/nullif(count(*),0)"
unit = "sum(rub)/nullif(sum(ready),0)"
metric("done", "Утверждено роликов", 28, 0, "sum(ready)", video)
metric("sla", "Выпуск за сутки", 28, 6, sla, video, " %")
metric("unit", "Расходы на выпуск", 28, 12, unit, video, " ₽")
card(
    "funnel",
    "Прохождение этапов, ролики",
    31,
    0,
    8,
    6,
    """with a as (select count(*) n,sum(script) s,sum(voice) v,sum(visual) g,sum(ready) r"""
    + source
    + video
    + """) select step "Этап",qty "Ролики" from a cross join lateral (values (1,'Создано',n),(2,'Сценарий',s),(3,'Озвучка',v),(4,'Визуал',g),(5,'Финал',r)) x(i,step,qty) order by i""",
    "row",
    graph("Этап", ["Ролики"], ["#88BF4D"]),
)
card(
    "cycle",
    "Медиана цикла производства, ч",
    31,
    8,
    10,
    6,
    grouped("round(" + median + ',2) "Часы"', video),
    "bar",
    graph("Период", ["Часы"], ["#A989C5"]),
)
card(
    "output",
    "Выпуск и экономика по дате создания",
    37,
    0,
    18,
    4,
    grouped(
        'count(*) "Задания",sum(ready) "Выпуск",round('
        + sla
        + ',1) "За сутки, %",round('
        + median
        + ',2) "Цикл, ч",round('
        + unit
        + ',2) "₽ / выпуск"',
        video,
    ),
)
card(
    "quality",
    "Качество и надёжность, %",
    41,
    0,
    18,
    4,
    grouped(
        """round(100.0*sum(first_script)/nullif(sum(script),0),1) "Сценарий с первого раза",
round(100.0*sum(first_voice)/nullif(sum(voice),0),1) "Озвучка без правок",
round(100.0*sum(cancelled)/count(*),1) "Отмены",round(100.0*sum(failed)/nullif(sum(jobs),0),1) "Ошибки заданий",
sum(failed) "Ошибок, шт.",sum(jobs) "Попыток, шт." """,
        video,
    ),
)
card(
    "",
    "**ОТК · ДЗ 3**   [Методика расчёта и целевые значения](https://github.com/ValeriKond/otk-content-factory/blob/main/docs/metrics.md) · Данные за неполные недели и месяцы учитываются в пределах фильтра.",
    45,
    0,
    18,
    2,
)
path = "dashboard/" + str(cfg["d"])
result = api(path, dict(parameters=params, dashcards=cards, width="full"), "PUT")
print(len(result["dashcards"]))
