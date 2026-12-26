# -*- coding: utf-8 -*-
import json
import os
import sys
import hashlib
import datetime

APP_DIR = "Classroom Dashboard"
ADMIN_SALT = "DutyRoster2026"
ADMIN_HASH = ""
WEB_PW_DEFAULT = "1234"

GRID_ROWS = 12
GRID_COLS = 20


def data_dir():
    base = os.environ.get("USERPROFILE")
    if not base:
        d, p = os.environ.get("HOMEDRIVE", ""), os.environ.get("HOMEPATH", "")
        if d and p:
            base = d + p
    if not base:
        base = os.path.expanduser("~")
    return os.path.join(base, APP_DIR)


def ensure_dir():
    d = data_dir()
    try:
        os.makedirs(d, exist_ok=True)
        return d
    except OSError:
        return os.path.dirname(os.path.abspath(sys.argv[0]))


DATA_FILE = os.path.join(ensure_dir(), "data.json")
MSG_FILE = os.path.join(ensure_dir(), "messages.txt")
BG_FILE = os.path.join(ensure_dir(), "background.png")
SET_BG_FILE = os.path.join(ensure_dir(), "settings_background.png")


def _blank_grid():
    return [["" for _ in range(GRID_COLS)] for _ in range(GRID_ROWS)]


def seed_rotation():
    return {
        "groups": [
            ["A1","A2","A3","A4","A5"],
            ["A6","A7","A8","A9"],
            ["A10","A11","A12","A13","A14"],
            ["A15","A16","A17","A18"],
            ["A19","A20","A21","A22","A23"],
            ["A24","A25","A26","A27"],
            ["A28","A29","A30","A31","A32"],
            ["A33","A34","A35","A36"],
        ],
        "base_date": "2026-12-12",
        "base_index": 1,
    }


DEFAULT_RULE_CODE = '''def split(members):
    n = len(members)
    if n == 0:
        return {"扫": [], "拖": [], "倒": []}
    if n == 1:
        return {"扫": [], "拖": [], "倒": list(members)}
    if n == 2:
        return {"扫": [], "拖": [members[0]], "倒": [members[1]]}
    if n == 3:
        return {"扫": [members[0]], "拖": [members[1]], "倒": [members[2]]}
    dao = [members[-1]]
    if n == 4:
        tuo = members[1:3]
        sao = [members[0]]
    elif n == 5:
        tuo = members[2:4]
        sao = members[0:2]
    else:
        tuo = members[n - 3:n - 1]
        sao = members[0:n - 3]
    return {"扫": sao, "拖": tuo, "倒": dao}
'''


_DEBUG_DAY = None


def debug_today():
    # 调试用：模拟今天
    if _DEBUG_DAY:
        return _DEBUG_DAY
    return datetime.date.today()


CLEANUP_SEED = [{'group': '1组', 'tasks': [{'task': '教室扫地（要扫座位）', 'members': [['B1', 'B2', 'B3', 'B4'], ['B5', 'B6', 'B7', 'B8'], ['B9', 'B10', 'B11', 'B12']]}, {'task': '教室拖地', 'members': [['B13', 'B14', 'B15'], ['B16', 'B17', 'B18'], ['B19', 'B20', 'B21']]}]}, {'group': '2组', 'tasks': [{'task': '清理桌椅1、2、3/4列垃圾并摆放整齐', 'members': [['B22'], ['B23'], ['B24']]}, {'task': '清理桌椅5、6、7、8列垃圾并摆放整齐', 'members': [['B25'], ['B26'], ['B27']]}]}, {'group': '3组', 'tasks': [{'task': '讲桌（抹擦、摆放）', 'members': [['B28'], ['B29'], ['B30']]}, {'task': '饮水机（湿擦）、多媒体（干擦）', 'members': [['B31'], ['B32'], ['B33']]}]}, {'group': '4组', 'tasks': [{'task': '黑板（湿擦+干擦）', 'members': [['B34'], ['B35'], ['B36']]}, {'task': '窗台、窗槽（整洁无灰尘、整齐摆放物品）', 'members': [['B37', 'B38'], ['B39', 'B40'], ['B41', 'B42']]}]}, {'group': '5组', 'tasks': [{'task': '倒垃圾，卫生角整齐摆放工具', 'members': [['B43'], ['B44'], ['B45']]}]}]


def default_data():
    return {
        "class_name": "高二二班",
        "ui_text": {
            "page_labor_title": "今日扫地",
            "page_qa_title": "问答",
            "page_board_title": "留言板",
            "page_rules_title": "规定",
            "page_settings_title": "设置",
            "nav_labor": "劳动",
            "nav_qa": "Q&A",
            "nav_board": "留言板",
            "nav_rules": "规定",
            "nav_settings": "设置",
            "label_time": "当前时间",
            "label_check": "检查时间",
        },
        "time_slots": [
            {"name": "上午", "range": "7:15-7:25"},
            {"name": "中午", "range": "12:10-12:20"},
            {"name": "下午", "range": "17:40-17:45"},
        ],
        "check_time": "17:45",
        "rotation": seed_rotation(),
        "rule_code": DEFAULT_RULE_CODE,
        "swap": {},
        "penalties": {},
        "cleanup": {"groups": CLEANUP_SEED, "base_date": "2026-12-30", "base_index": 0},
        "grid": _blank_grid(),
        "grid_box": {"r0": 0, "c0": 0, "r1": GRID_ROWS - 1, "c1": GRID_COLS - 1},
        "win_mode": "fullscreen",
        "win_size": "1280x800",
        "autostart_app": False,
        "autostart_ui": True,
        "tray_hide": True,
        "font_size": 21,
        "bg_opacity": 100,
        "alarm": {"enabled": False, "time": "17:30"},
        "grid_layers": [],
        "grid_layer_active": 0,
        "ui_theme": "dark",
        "bg_image": "",
        "web_pw": WEB_PW_DEFAULT,
        "web_port": 25565,
        "faq": [
            {"q": "值日怎么排的？", "a": "按组轮换，每天一组，周日休息。周三下午另外安排大扫除。"},
            {"q": "临时有事怎么办？", "a": "找当天的同学在设置里做一次「人员调换」，只对当天有效。"}
        ],
        "rules": [
            {"q": "打扫时间", "a": "7:15-7:25、12:10-12:20、17:40-17:45，检查时间 17:45。"},
            {"q": "打扫要求", "a": "地面扫干净、拖干净，垃圾倒掉，桌椅摆整齐。"}
        ],
        "onboarded": False,
        "debug_token": "",
        "admin_hash": ""
    }


def _migrate(d):
    base = default_data()
    for k, v in base.items():
        d.setdefault(k, v)
    if not isinstance(d.get("admin_hash"), str):
        d["admin_hash"] = ""
    d["onboarded"] = bool(d.get("onboarded"))
    try:
        if int(d.get("web_port") or 0) == 8080:
            d["web_port"] = 25565
    except Exception:
        d["web_port"] = 25565

    if not isinstance(d.get("ui_text"), dict):
        d["ui_text"] = dict(base["ui_text"])
    else:
        for k, v in base["ui_text"].items():
            d["ui_text"].setdefault(k, v)

    rot = d.get("rotation")
    if not isinstance(rot, dict):
        rot = seed_rotation()
    if not isinstance(rot.get("groups"), list):
        rot["groups"] = []
    rot["groups"] = [g for g in rot["groups"] if isinstance(g, list) and g]
    if not rot["groups"]:
        rot = seed_rotation()
    rot.setdefault("base_date", "2026-12-12")
    rot.setdefault("base_index", 1)
    d["rotation"] = rot

    d.pop("tasks", None)

    for key in ("faq", "rules", "time_slots"):
        if not isinstance(d.get(key), list):
            d[key] = base[key]

    slots = [s for s in d.get("time_slots", []) if isinstance(s, dict)]
    if slots:
        d["time_slots"] = slots

    if not isinstance(d.get("swap"), dict):
        d["swap"] = {}
    if not isinstance(d.get("rule_code"), str) or not d["rule_code"].strip():
        d["rule_code"] = DEFAULT_RULE_CODE

    g = d.get("grid")
    if not isinstance(g, list) or len(g) != GRID_ROWS or any(
            not isinstance(r, list) or len(r) != GRID_COLS for r in g):
        old = g if isinstance(g, list) else []
        ng = _blank_grid()
        for i in range(min(len(old), GRID_ROWS)):
            row = old[i] if isinstance(old[i], list) else []
            for j in range(min(len(row), GRID_COLS)):
                v = row[j]
                if isinstance(v, str):
                    ng[i][j] = v
        d["grid"] = ng

    b = d.get("grid_box")
    ok = isinstance(b, dict) and all(k in b for k in ("r0", "c0", "r1", "c1"))
    if not ok:
        d["grid_box"] = {"r0": 0, "c0": 0, "r1": GRID_ROWS - 1, "c1": GRID_COLS - 1}
    else:
        d["grid_box"] = {
            "r0": max(0, min(GRID_ROWS - 1, int(b["r0"]))),
            "c0": max(0, min(GRID_COLS - 1, int(b["c0"]))),
            "r1": max(0, min(GRID_ROWS - 1, int(b["r1"]))),
            "c1": max(0, min(GRID_COLS - 1, int(b["c1"]))),
        }
        bb = d["grid_box"]
        if bb["r1"] < bb["r0"]:
            bb["r1"] = bb["r0"]
        if bb["c1"] < bb["c0"]:
            bb["c1"] = bb["c0"]

    if d.get("win_mode") not in ("window", "borderless", "fullscreen"):
        d["win_mode"] = "fullscreen"
    try:
        fs = int(d.get("font_size", 21))
    except Exception:
        fs = 21
    d["font_size"] = max(15, min(30, fs))
    try:
        op = int(d.get("bg_opacity", 100))
    except Exception:
        op = 100
    d["bg_opacity"] = max(0, min(100, op))
    al = d.get("alarm")
    if not isinstance(al, dict):
        al = {"enabled": False, "time": "17:30"}
    al.setdefault("enabled", False)
    al.setdefault("time", "17:30")
    d["alarm"] = al
    c = d.get("cleanup")
    if not isinstance(c, dict):
        c = {}
    if not isinstance(c.get("groups"), list):
        c["groups"] = []
    if not c["groups"]:
        c["groups"] = CLEANUP_SEED
    c.setdefault("base_date", "2026-12-30")
    c.setdefault("base_index", 0)
    if not c.get("base_date"):
        c["base_date"] = "2026-12-30"
    d["cleanup"] = c
    if not isinstance(d.get("grid_layers"), list):
        d["grid_layers"] = []
    if d.get("grid_layers"):
        n = len(d["grid_layers"])
        ai = d.get("grid_layer_active", 0)
        try:
            ai = int(ai)
        except Exception:
            ai = 0
        if ai < 0 or ai >= n:
            ai = 0
        d["grid_layer_active"] = ai
        cur = d["grid_layers"][ai]
        if isinstance(cur, dict):
            if isinstance(cur.get("grid"), list):
                d["grid"] = cur["grid"]
            if isinstance(cur.get("box"), dict):
                d["grid_box"] = cur["box"]
    return d


# ---------- 读写 ----------
def load_data():
    if not os.path.exists(DATA_FILE):
        d = _migrate(default_data())
        save_data(d)
        return d
    try:
        with open(DATA_FILE, "r", encoding="utf-8-sig") as f:
            d = json.load(f)
    except Exception:
        d = _migrate(default_data())
        save_data(d)
        return d
    return _migrate(d)


def save_data(d):
    tmp = DATA_FILE + ".tmp"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=2)
        os.replace(tmp, DATA_FILE)
    except Exception:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except Exception:
            pass


def load_msgs():
    if not os.path.exists(MSG_FILE):
        return []
    try:
        with open(MSG_FILE, "r", encoding="utf-8") as f:
            return [x.rstrip("\n") for x in f if x.strip()]
    except Exception:
        return []


def add_msg(t, web=False):
    t = t.replace("\n", " ").strip()
    if not t:
        return
    if web:
        t = t + "（来自于网页端）"
    try:
        with open(MSG_FILE, "a", encoding="utf-8") as f:
            f.write(t + "\n")
    except Exception:
        pass


def save_msgs(lines):
    tmp = MSG_FILE + ".tmp"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            for x in lines:
                f.write(x.rstrip("\n") + "\n")
        os.replace(tmp, MSG_FILE)
    except Exception:
        pass


def hash_pw(pw):
    return hashlib.sha256((ADMIN_SALT + str(pw)).encode("utf-8")).hexdigest()


DEFAULT_PW = "1234"
OLD_SALTS = ("DutyRoster2026", "placeholder-salt")


def check_admin(pw):
    d = load_data()
    h = str(d.get("admin_hash") or "") or ADMIN_HASH
    if not h:
        # 没设过密码：默认 1234
        return str(pw) == DEFAULT_PW
    pw = str(pw)
    if hash_pw(pw) == h:
        return True
    # 兼容旧盐（v2.7.1 之前的占位版用的是 placeholder-salt）
    for salt in OLD_SALTS:
        if hashlib.sha256((salt + pw).encode("utf-8")).hexdigest() == h:
            return True
    return False


def check_web(pw):
    d = load_data()
    return pw == str(d.get("web_pw", WEB_PW_DEFAULT))


# ---------- 轮换 ----------
def _active_days_between(d1, d2):
    if d2 < d1:
        return -_active_days_between(d2, d1)
    n = 0
    cur = d1
    while cur < d2:
        cur += datetime.timedelta(days=1)
        if cur.isoweekday() != 7:
            n += 1
    return n


def today_group_index(rot, today=None, penalties=None):
    groups = rot.get("groups", [])
    if not groups:
        return None
    today = today or datetime.date.today()
    if today.isoweekday() == 7:
        return None
    bd = rot.get("base_date", "")
    bi = rot.get("base_index", 0)
    try:
        base = datetime.date.fromisoformat(bd)
    except Exception:
        base = today
    delta = _active_days_between(base, today)
    if penalties:
        try:
            delta -= count_penalties_between(penalties, base, today)
        except Exception:
            pass
    return (bi + delta) % len(groups)


def count_penalties_between(penalties, d1, d2):
    n = 0
    for k in (penalties or {}).keys():
        try:
            d = datetime.date.fromisoformat(k)
        except Exception:
            continue
        if d1 < d <= d2:
            n += 1
    return n


def penalty_for(data, day=None):
    day = day or datetime.date.today()
    p = (data.get("penalties") or {}).get(day.isoformat())
    if not p:
        return None
    return p


def split_tasks(members, code=None):
    if code is None:
        try:
            code = load_data().get("rule_code") or DEFAULT_RULE_CODE
        except Exception:
            code = DEFAULT_RULE_CODE
    env = {}
    try:
        exec(compile(code, "<rule>", "exec"), env)
        fn = env.get("split")
        if not callable(fn):
            raise ValueError("no split")
        out = fn(list(members))
        if not isinstance(out, dict):
            raise ValueError("not dict")
        return {"扫": list(out.get("扫", [])),
                "拖": list(out.get("拖", [])),
                "倒": list(out.get("倒", []))}
    except Exception:
        env2 = {}
        exec(compile(DEFAULT_RULE_CODE, "<rule>", "exec"), env2)
        return env2["split"](list(members))


def split_seed(day, idx):
    # 同一天同一组 → 同一个种子；换天、换组就变
    raw = "%s|%s" % (day.isoformat(), idx)
    return int(hashlib.sha256(raw.encode("utf-8")).hexdigest()[:12], 16)


def shuffled_members(members, day=None, idx=0):
    import random
    ms = list(members)
    rnd = random.Random(split_seed(day or datetime.date.today(), idx))
    rnd.shuffle(ms)
    return ms


def today_tasks(rot, day=None, penalties=None):
    day = day or datetime.date.today()
    idx = today_group_index(rot, day, penalties)
    if idx is None:
        return None, [], {"扫": [], "拖": [], "倒": []}
    groups = rot.get("groups", [])
    members = list(groups[idx])
    t = split_tasks(shuffled_members(members, day, idx))
    return idx, members, t


def apply_swap(data, t, day=None):
    day = (day or datetime.date.today()).isoformat()
    pairs = data.get("swap", {}).get(day, [])
    if not pairs:
        return t
    loc = {}
    for task in ("扫", "拖", "倒"):
        for i, p in enumerate(t[task]):
            loc[p] = (task, i)
    for a, b in pairs:
        if a in loc and b in loc:
            ta, ia = loc[a]
            tb, ib = loc[b]
            t[ta][ia], t[tb][ib] = b, a
            loc[a], loc[b] = (tb, ib), (ta, ia)
    return t


def clean_old_swap(data, keep_days=3):
    sw = data.get("swap", {})
    if not sw:
        return data
    today = datetime.date.today()
    cut = (today - datetime.timedelta(days=keep_days)).isoformat()
    for k in list(sw.keys()):
        if k < cut:
            sw.pop(k, None)
    return data

def _wednesdays_between(d1, d2):
    if d2 < d1:
        return -_wednesdays_between(d2, d1)
    n = 0
    cur = d1
    while cur < d2:
        cur += datetime.timedelta(days=1)
        if cur.isoweekday() == 3:
            n += 1
    return n


def cleanup_for_day(data, day=None):
    day = day or datetime.date.today()
    c = data.get("cleanup") or {}
    groups = c.get("groups") or []
    if not groups:
        return None
    bd = c.get("base_date", "")
    bi = c.get("base_index", 0)
    try:
        base = datetime.date.fromisoformat(bd)
    except Exception:
        base = day
    delta = _wednesdays_between(base, day)
    idx = (bi + delta) % len(groups)
    g = groups[idx]
    if not isinstance(g, dict):
        return None
    tasks = []
    for tk in (g.get("tasks") or []):
        if not isinstance(tk, dict):
            continue
        ms = tk.get("members") or []
        cols = len(ms)
        if cols > 1:
            # 同一组轮到的次数：每绕一圈算一次
            turn = delta // len(groups)
            take = ms[turn % cols]
        elif cols == 1:
            take = ms[0]
        else:
            take = []
        tasks.append({"task": tk.get("task", ""), "members": list(take or [])})
    return {"index": idx, "group": g.get("group", ""), "tasks": tasks}
