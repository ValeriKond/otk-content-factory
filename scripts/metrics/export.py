"""Read a consistent factory snapshot and atomically refresh the reporting table."""

import csv
import io
import json
import re
import sqlite3
import subprocess
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

MSK = timezone(timedelta(hours=3))


def utc(value):
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def classify(events):
    seen = set()
    for e in events:
        msg = e["message"]
        scene = re.match(r"Сцена (\d+): (.*)", msg)
        kind = "other"
        if scene:
            num, action = scene.groups()
            if action.startswith("проверка кадров"):
                sheet = json.loads(e["data"] or "{}").get("sheet", "")
                match = re.search(r"scene-(\d+)-v", sheet)
                key = ("qa", match[1] if match else "idx" + num)
                kind = "again" if key in seen else "first"
                seen.add(key)
            elif action.startswith(
                ("правки применены", "исправлена ошибка компиляции", "точечная правка")
            ):
                kind = "visual"
            elif action.startswith(("подача изменена", "модель изменила слова")):
                kind = "voice"
            elif action.startswith(("озвучено", "код сгенерирован")):
                key = (e["stage"], num)
                if key in seen:
                    kind = "voice" if e["stage"] == "voiceover" else "visual"
                seen.add(key)
        yield e, kind


def rows(db, now):
    for v in db.execute(
        "SELECT id,type,format,created_at,deleted_at,status,total_cost,script_version FROM videos"
    ):
        vid = (v["id"],)
        dims = (
            {"training": "Обучающий", "marketing": "Маркетинговый"}.get(
                v["type"], "Другой"
            ),
            v["format"],
        )
        events = db.execute(
            "SELECT ts,message,stage,cost,duration_ms,data FROM events WHERE video_id=? ORDER BY julianday(ts),id",
            vid,
        )
        daily = defaultdict(lambda: [Decimal(0), 0, 0, 0])
        messages = set()
        assembled = False
        finish = None
        for e, kind in classify(events):
            time = utc(e["ts"])
            messages.add(e["message"])
            if e["stage"] == "final":
                if e["message"].startswith("MP4 собран"):
                    assembled = True
                if assembled and e["message"] == "Финал утверждён" and finish is None:
                    finish = time
            if e["cost"] is None and kind == "other":
                continue
            a = daily[time.astimezone(MSK).date(), kind]
            a[0] += Decimal(str(e["cost"] or 0))
            a[1] += int(e["cost"] is not None)
            a[2] += e["duration_ms"] or 0
            a[3] += int(e["duration_ms"] is not None)
        for (day, kind), values in daily.items():
            yield [day, *dims, kind, *values, *([None] * 10)]
        start = utc(v["created_at"])
        if v["deleted_at"] or now - start < timedelta(days=1):
            continue
        jobs = list(db.execute("SELECT kind,status FROM jobs WHERE video_id=?", vid))
        script = "Сценарий утверждён" in messages
        voice = "Озвучка утверждена" in messages
        hours = (finish - start).total_seconds() / 3600 if finish else None
        yield [
            start.astimezone(MSK).date(),
            *dims,
            "video",
            v["total_cost"],
            0,
            0,
            0,
            hours,
            int(script),
            int(voice),
            int("Визуал утверждён" in messages),
            int(script and v["script_version"] == 1),
            int(voice and not any(j["kind"] == "voice.revise" for j in jobs)),
            int(v["status"] == "cancelled"),
            sum(j["status"] == "failed" for j in jobs),
            sum(j["status"] in ("done", "failed") for j in jobs),
            int(finish is not None),
        ]


def refresh(path):
    db = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    db.execute("BEGIN")
    data = list(rows(db, datetime.now(timezone.utc)))
    db.close()
    if not data:
        raise ValueError("Empty snapshot")
    sql = io.StringIO()
    sql.write(
        """BEGIN;
CREATE SCHEMA IF NOT EXISTS factory_hw3;
CREATE TABLE IF NOT EXISTS factory_hw3.production (
 day date, category text, fmt text, kind text, rub numeric, calls int, ms bigint, timed int,
 hours numeric, script int, voice int, visual int, first_script int, first_voice int,
 cancelled int, failed int, jobs int, ready int, refreshed timestamptz default now());
DELETE FROM factory_hw3.production;
COPY factory_hw3.production(day,category,fmt,kind,rub,calls,ms,timed,hours,script,voice,visual,first_script,first_voice,cancelled,failed,jobs,ready) FROM STDIN WITH CSV;
"""
    )
    csv.writer(sql, lineterminator="\n").writerows(data)
    sql.write("\\.\nCOMMIT;\n")
    subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            "dwh_db_main",
            "sh",
            "-c",
            'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
        ],
        input=sql.getvalue(),
        text=True,
        check=True,
    )


if __name__ == "__main__":
    refresh(sys.argv[1])
