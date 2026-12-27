# -*- coding: utf-8 -*-
import os
import sys
import json
import shutil
import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_data as LD

try:
    from PIL import Image
    HAS_PIL = True
except Exception:
    HAS_PIL = False

APP_VERSION = "2.7.5"
CRDB1_DIR_KEY = "crdb1_backup"


def _json_default(o):
    if isinstance(o, (set, tuple)):
        return list(o)
    return str(o)


def send_json(handler, obj, code=200):
    raw = json.dumps(obj, ensure_ascii=False, default=_json_default).encode("utf-8")
    handler.send_response(code)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(raw)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.send_header("Access-Control-Allow-Headers", "Content-Type")
    handler.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
    handler.end_headers()
    handler.wfile.write(raw)


REPO = "linghaoyi0318/ClassHub"


def _ver_tuple(v):
    out = []
    for x in str(v or "").strip().lstrip("vV").split("."):
        try:
            out.append(int(x))
        except Exception:
            out.append(0)
    while len(out) < 3:
        out.append(0)
    return tuple(out[:3])


def _release_urls():
    base = "api.github.com/repos/%s/releases/latest" % REPO
    return [
        ("github", "https://" + base),
        ("ghfast", "https://ghfast.top/https://" + base),
        ("gh-proxy", "https://gh-proxy.com/https://" + base),
        ("jsdelivr", "https://cdn.jsdelivr.net/gh/%s@latest/release.json" % REPO),
    ]


def _fetch_release(url, timeout=2.5):
    import urllib.request, time
    t0 = time.time()
    req = urllib.request.Request(url, headers={
        "User-Agent": "CRDB/" + APP_VERSION,
        "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read().decode("utf-8", "replace")
    return json.loads(raw), time.time() - t0


def check_update():
    # 4 个源同时试，每个 2.5s 超时，总共最多等 4s
    import threading, time
    info = {"ok": False, "current": APP_VERSION, "latest": "",
            "has_update": False, "url": "", "notes": "", "asset": "",
            "mirror": "", "mirrors": [], "ms": None}
    results = []
    lock = threading.Lock()
    deadline = time.time() + 4

    def worker(name, url):
        try:
            obj, sec = _fetch_release(url)
            with lock:
                results.append((name, True, int(sec * 1000), obj, None))
        except Exception as e:
            with lock:
                results.append((name, False, None, None, str(e)[:80]))

    ths = []
    for name, url in _release_urls():
        t = threading.Thread(target=worker, args=(name, url), daemon=True)
        t.start()
        ths.append(t)
    for t in ths:
        left = max(0, deadline - time.time())
        t.join(left)

    with lock:
        done = list(results)
    seen = []
    ok_obj = None
    ok_name = None
    ok_ms = None
    for name, ok, ms, obj, err in done:
        seen.append({"name": name, "ok": ok, "ms": ms, "err": err} if not ok
                    else {"name": name, "ok": True, "ms": ms})
        if ok and ok_obj is None:
            ok_obj, ok_name, ok_ms = obj, name, ms
    # 没回来的源也算失败
    got = {r[0] for r in done}
    for name, _u in _release_urls():
        if name not in got:
            seen.append({"name": name, "ok": False, "ms": None,
                         "err": "超时"})
    info["mirrors"] = sorted(seen, key=lambda x: (not x["ok"], x["ms"] or 999999))
    if ok_obj is None:
        info["error"] = "所有源都连不上"
        return info
    tag = str(ok_obj.get("tag_name") or "")
    info["latest"] = tag
    info["url"] = str(ok_obj.get("html_url") or "")
    info["notes"] = str(ok_obj.get("body") or "")
    for a in (ok_obj.get("assets") or []):
        nm = str(a.get("name") or "")
        if nm.lower().endswith(".zip"):
            info["asset"] = str(a.get("browser_download_url") or "")
            break
    info["has_update"] = _ver_tuple(tag) > _ver_tuple(APP_VERSION)
    info["mirror"] = ok_name
    info["ms"] = ok_ms
    info["ok"] = True
    return info


def day_view(data, day):
    d = data
    today = day
    rot = d.get("rotation", {})
    out = {
        "date": today.isoformat(),
        "weekday": today.isoweekday(),
        "is_sunday": today.isoweekday() == 7,
        "class_name": d.get("class_name", ""),
        "time_slots": d.get("time_slots", []),
        "check_time": d.get("check_time", ""),
        "group_index": None,
        "group_no": None,
        "group_total": len(rot.get("groups", [])),
        "members": [],
        "tasks": {"扫": [], "拖": [], "倒": []},
        "grid": d.get("grid") or [],
        "grid_box": d.get("grid_box") or {"r0": 0, "c0": 0, "r1": 9, "c1": 9},
        "swap": (d.get("swap") or {}).get(today.isoformat(), []),
    }
    cwd = int((d.get("cleanup") or {}).get("weekday", 3) or 3)
    if today.isoweekday() == cwd:
        cg = LD.cleanup_for_day(d, today)
        if cg:
            out["cleanup_group"] = cg["group"]
            out["cleanup_tasks"] = cg["tasks"]
            out["cleanup_index"] = cg["index"]
    pen = LD.penalty_for(d, today)
    if pen:
        out["is_penalty"] = True
        out["penalty"] = pen
        out["tasks"] = {
            "扫": list((pen.get("tasks") or {}).get("扫") or []),
            "拖": list((pen.get("tasks") or {}).get("拖") or []),
            "倒": list((pen.get("tasks") or {}).get("倒") or [])
        }
        out["members"] = list(pen.get("members") or [])
        out["group_no"] = None
        out["group_index"] = None
        return out
    idx, members, t = LD.today_tasks(rot, today, d.get("penalties"))
    if idx is None:
        return out
    t = LD.apply_swap(d, t, today)
    out["group_index"] = idx
    out["group_no"] = idx + 1
    out["members"] = members
    out["tasks"] = t
    return out


def today_view(data=None):
    d = data or LD.load_data()
    today = LD.debug_today()
    out = day_view(d, today)
    out["tomorrow"] = day_view(d, today + datetime.timedelta(days=1))
    out["tomorrow"]["swap"] = []
    out["debug_date"] = today.isoformat() if LD._DEBUG_DAY else None
    return out

def _debug_ok(q, body=None):
    tok = (q.get("token") or [""])[0]
    if not tok and body:
        tok = str(body.get("token") or "")
    if not tok:
        return False
    d = LD.load_data()
    return tok == (d.get("debug_token") or "")


def set_debug_date(ds):
    # 空字符串或 None → 恢复真日期
    if not ds:
        LD._DEBUG_DAY = None
        return True
    try:
        LD._DEBUG_DAY = datetime.date.fromisoformat(str(ds))
        return True
    except Exception:
        return False


class Handler(BaseHTTPRequestHandler):
    server_version = "CRDB2/" + APP_VERSION

    def log_message(self, fmt, *args):
        pass

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if not n:
            return {}
        raw = self.rfile.read(n).decode("utf-8", "replace")
        ctype = (self.headers.get("Content-Type") or "").lower()
        if "json" in ctype:
            try:
                return json.loads(raw)
            except Exception:
                return {}
        form = parse_qs(raw)
        return {k: (v[0] if len(v) == 1 else v) for k, v in form.items()}

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.end_headers()

    # ---------- GET ----------
    def do_GET(self):
        u = urlparse(self.path)
        p = u.path
        q = parse_qs(u.query)

        if p == "/api/ping":
            send_json(self, {"ok": True, "version": APP_VERSION,
                             "pillow": HAS_PIL,
                             "data_dir": LD.ensure_dir()})
            return

        if p == "/api/data":
            send_json(self, LD.load_data())
            return

        if p == "/api/today":
            send_json(self, today_view())
            return
        if p == "/api/debug/state":
            if not _debug_ok(q):
                send_json(self, {"ok": False, "error": "未配对"}, 403)
                return
            send_json(self, {"ok": True,
                             "debug_date": LD._DEBUG_DAY.isoformat() if LD._DEBUG_DAY else None,
                             "real_date": datetime.date.today().isoformat()})
            return

        if p == "/api/messages":
            send_json(self, {"messages": LD.load_msgs()})
            return

        if p == "/api/preview":
            ds = (q.get("date") or [""])[0]
            try:
                day = datetime.date.fromisoformat(ds)
            except Exception:
                day = datetime.date.today()
            d = LD.load_data()
            idx, members, t = LD.today_tasks(d.get("rotation", {}), day, d.get("penalties"))
            send_json(self, {"date": day.isoformat(),
                             "is_sunday": day.isoweekday() == 7,
                             "group_no": None if idx is None else idx + 1,
                             "members": members, "tasks": t})
            return

        if p == "/api/background":
            path = LD.BG_FILE
            if not os.path.exists(path):
                send_json(self, {"ok": False, "reason": "no background"})
                return
            try:
                with open(path, "rb") as f:
                    raw = f.read()
                import base64
                ext = os.path.splitext(path)[1].lower()
                mime = "image/png" if ext == ".png" else "image/jpeg"
                send_json(self, {"ok": True,
                                 "data": "data:%s;base64,%s"
                                         % (mime, base64.b64encode(raw).decode())})
            except Exception as e:
                send_json(self, {"ok": False, "reason": str(e)})
            return

        if p == "/api/settings_background":
            path = LD.SET_BG_FILE
            if not os.path.exists(path):
                send_json(self, {"ok": False, "reason": "no background"})
                return
            try:
                with open(path, "rb") as f:
                    raw = f.read()
                import base64
                send_json(self, {"ok": True,
                                 "data": "data:image/png;base64,%s"
                                         % base64.b64encode(raw).decode()})
            except Exception as e:
                send_json(self, {"ok": False, "reason": str(e)})
            return

        if p == "/api/rule_default":
            send_json(self, {"code": LD.DEFAULT_RULE_CODE})
            return

        if p == "/api/check_update":
            send_json(self, check_update())
            return

        send_json(self, {"error": "not found"}, 404)

    # ---------- POST ----------
    def do_POST(self):
        u = urlparse(self.path)
        p = u.path
        body = self._body()

        if p == "/api/login":
            pw = str(body.get("password") or "")
            send_json(self, {"ok": LD.check_admin(pw)})
            return

        if p == "/api/set_password":
            pw = str(body.get("password") or "")
            if not pw:
                send_json(self, {"ok": False, "error": "密码不能为空"})
                return
            d = LD.load_data()
            d["admin_hash"] = LD.hash_pw(pw)
            LD.save_data(d)
            send_json(self, {"ok": True})
            return

        if p == "/api/onboarded":
            d = LD.load_data()
            d["onboarded"] = True
            LD.save_data(d)
            send_json(self, {"ok": True})
            return

        if p == "/api/debug/date":
            if not _debug_ok(q, body):
                send_json(self, {"ok": False, "error": "未配对"}, 403)
                return
            ds = body.get("date")
            ok = set_debug_date(ds)
            send_json(self, {"ok": ok, "debug_date": LD._DEBUG_DAY.isoformat() if LD._DEBUG_DAY else None})
            return
        if p == "/api/debug/pair":
            import secrets
            d = LD.load_data()
            code = "%06d" % (secrets.randbelow(1000000))
            d["debug_token"] = code
            LD.save_data(d)
            send_json(self, {"ok": True, "token": code})
            return
        if p == "/api/debug/unpair":
            d = LD.load_data()
            d["debug_token"] = ""
            LD.save_data(d)
            send_json(self, {"ok": True})
            return
        if p == "/api/debug/clear_password":
            if not _debug_ok(q, body):
                send_json(self, {"ok": False, "error": "未配对"}, 403)
                return
            d = LD.load_data()
            d["admin_hash"] = ""
            LD.save_data(d)
            send_json(self, {"ok": True})
            return
        if p == "/api/debug/set_password":
            if not _debug_ok(q, body):
                send_json(self, {"ok": False, "error": "未配对"}, 403)
                return
            pw = str(body.get("password") or "")
            if not pw:
                send_json(self, {"ok": False, "error": "密码不能为空"})
                return
            d = LD.load_data()
            d["admin_hash"] = LD.hash_pw(pw)
            LD.save_data(d)
            send_json(self, {"ok": True})
            return
        if p == "/api/save":
            data = body.get("data")
            if not isinstance(data, dict):
                send_json(self, {"ok": False, "error": "缺少 data"}, 400)
                return
            # 分工代码试跑，跑不通就退回默认
            code = data.get("rule_code") or ""
            if code.strip():
                try:
                    compile(code, "<rule>", "exec")
                    env = {}
                    exec(compile(code, "<rule>", "exec"), env)
                    if not callable(env.get("split")):
                        raise ValueError("缺少 split 函数")
                    t = env["split"](["甲", "乙", "丙", "丁", "戊", "己"])
                    if not isinstance(t, dict):
                        raise ValueError("split 返回的不是 dict")
                except Exception as e:
                    print("[rule] fallback:", e)
            cur = LD.load_data()
            cur.update(data)
            cur = LD._migrate(cur)
            LD.clean_old_swap(cur)
            LD.save_data(cur)
            send_json(self, {"ok": True})
            return

        if p == "/api/rule_check":
            code = str(body.get("code") or "")
            try:
                compile(code, "<rule>", "exec")
                env = {}
                exec(compile(code, "<rule>", "exec"), env)
                fn = env.get("split")
                if not callable(fn):
                    send_json(self, {"ok": False, "error": "缺少 split 函数"})
                    return
                results = {}
                for n in (4, 5, 6):
                    mem = ["P%d" % i for i in range(n)]
                    r = fn(list(mem))
                    if not isinstance(r, dict):
                        send_json(self, {"ok": False, "error": "返回不是 dict"})
                        return
                    results[str(n)] = {k: list(r.get(k, []))
                                       for k in ("扫", "拖", "倒")}
                send_json(self, {"ok": True, "preview": results})
            except Exception as e:
                send_json(self, {"ok": False, "error": str(e)})
            return

        if p == "/api/swap":
            a = str(body.get("a") or "")
            b = str(body.get("b") or "")
            ds = str(body.get("date") or "")
            try:
                day = datetime.date.fromisoformat(ds) if ds else datetime.date.today()
            except Exception:
                day = datetime.date.today()
            if not a or not b or a == b:
                send_json(self, {"ok": False, "error": "需要两个不同的人"})
                return
            d = LD.load_data()
            idx, members, t = LD.today_tasks(d.get("rotation", {}), day, d.get("penalties"))
            if idx is None:
                send_json(self, {"ok": False, "error": "当天没有排班"})
                return
            t = LD.apply_swap(d, t, day)
            loc = {}
            for task in ("扫", "拖", "倒"):
                for i, p2 in enumerate(t.get(task, [])):
                    loc[p2] = task
            if a not in loc or b not in loc:
                send_json(self, {"ok": False, "error": "有人不在当天名单里"})
                return
            if loc[a] == loc[b]:
                send_json(self, {"ok": False, "error": "两人已在同一任务上"})
                return
            key = day.isoformat()
            sw = d.setdefault("swap", {})
            sw.setdefault(key, []).append([a, b])
            LD.save_data(d)
            send_json(self, {"ok": True, "tasks": LD.apply_swap(
                d, {k: list(v) for k, v in t.items()}, day)})
            return

        if p == "/api/swap_clear":
            d = LD.load_data()
            key = (str(body.get("date") or "") or
                   datetime.date.today().isoformat())
            d.get("swap", {}).pop(key, None)
            LD.save_data(d)
            send_json(self, {"ok": True})
            return

        if p == "/api/penalty_set":
            ds = str(body.get("date") or "")
            try:
                day = datetime.date.fromisoformat(ds)
            except Exception:
                send_json(self, {"ok": False, "error": "日期不对"})
                return
            tasks = body.get("tasks") or {}
            if not isinstance(tasks, dict):
                send_json(self, {"ok": False, "error": "分工格式不对"})
                return
            clean = {"扫": [], "拖": [], "倒": []}
            seen = set()
            for k in ("扫", "拖", "倒"):
                for nm in (tasks.get(k) or []):
                    nm = str(nm).strip()
                    if nm and nm not in seen:
                        clean[k].append(nm)
                        seen.add(nm)
            if not seen:
                send_json(self, {"ok": False, "error": "至少选一个人"})
                return
            d = LD.load_data()
            pen = d.setdefault("penalties", {})
            pen[day.isoformat()] = {
                "tasks": clean,
                "members": list(seen)
            }
            LD.save_data(d)
            send_json(self, {"ok": True})
            return

        if p == "/api/penalty_clear":
            ds = str(body.get("date") or "")
            d = LD.load_data()
            pen = d.get("penalties") or {}
            if ds:
                pen.pop(ds, None)
            else:
                pen = {}
            d["penalties"] = pen
            LD.save_data(d)
            send_json(self, {"ok": True})
            return

        if p == "/api/cleanup_set":
            gr = body.get("groups")
            if not isinstance(gr, list):
                send_json(self, {"ok": False, "error": "格式不对"})
                return
            out = []
            for it in gr:
                if not isinstance(it, dict):
                    continue
                gname = str(it.get("group") or "").strip()
                tasks = []
                for tk in (it.get("tasks") or []):
                    if not isinstance(tk, dict):
                        continue
                    tn = str(tk.get("task") or "").strip()
                    members = []
                    for col in (tk.get("members") or []):
                        if isinstance(col, list):
                            members.append([str(x).strip() for x in col if str(x).strip()])
                        elif isinstance(col, str):
                            members.append([x.strip() for x in col.replace("，", ",").split(",") if x.strip()])
                    if tn or members:
                        tasks.append({"task": tn, "members": members})
                if gname or tasks:
                    out.append({"group": gname, "tasks": tasks})
            d = LD.load_data()
            old = d.get("cleanup") or {}
            base_date = body.get("base_date") or old.get("base_date") or ""
            base_index = body.get("base_index")
            if base_index is None:
                base_index = old.get("base_index", 0)
            wd = body.get("weekday")
            if wd is None:
                wd = old.get("weekday", 3)
            try:
                wd = int(wd)
            except Exception:
                wd = 3
            if wd < 1 or wd > 7:
                wd = 3
            d["cleanup"] = {"groups": out, "base_date": base_date,
                             "base_index": int(base_index or 0), "weekday": wd}
            LD.save_data(d)
            send_json(self, {"ok": True})
            return

        if p == "/api/message":
            text = str(body.get("text") or "").strip()
            if not text:
                send_json(self, {"ok": False, "error": "内容为空"})
                return
            st = datetime.datetime.now().strftime("%m-%d %H:%M")
            LD.add_msg("[%s] %s" % (st, text),
                       web=bool(body.get("web")))
            send_json(self, {"ok": True, "messages": LD.load_msgs()})
            return

        if p == "/api/message_delete":
            idx = body.get("index")
            msgs = LD.load_msgs()
            try:
                idx = int(idx)
            except Exception:
                send_json(self, {"ok": False, "error": "index 无效"})
                return
            if 0 <= idx < len(msgs):
                msgs.pop(idx)
                LD.save_msgs(msgs)
                send_json(self, {"ok": True, "messages": msgs})
            else:
                send_json(self, {"ok": False, "error": "越界"})
            return

        if p == "/api/background":
            src = str(body.get("path") or "")
            if not src:
                send_json(self, {"ok": False, "error": "没有图片"})
                return
            target = LD.SET_BG_FILE if body.get("scope") == "settings" else LD.BG_FILE
            try:
                if src.startswith("data:"):
                    import base64
                    b64 = src.split(",", 1)[1] if "," in src else ""
                    raw = base64.b64decode(b64)
                    with open(target, "wb") as f:
                        f.write(raw)
                elif os.path.exists(src):
                    ext = os.path.splitext(src)[1].lower()
                    if ext in (".png", ".gif"):
                        shutil.copyfile(src, target)
                    else:
                        if not HAS_PIL:
                            send_json(self, {"ok": False,
                                             "error": "需要 Pillow 才能转换这种格式"})
                            return
                        im = Image.open(src)
                        if im.mode not in ("RGB", "RGBA"):
                            im = im.convert("RGBA")
                        im.save(target, "PNG")
                else:
                    send_json(self, {"ok": False, "error": "文件不存在"})
                    return
            except Exception as e:
                send_json(self, {"ok": False, "error": str(e)})
                return
            if body.get("scope") != "settings":
                d = LD.load_data()
                d["bg_image"] = LD.BG_FILE
                LD.save_data(d)
            send_json(self, {"ok": True})
            return
        if p == "/api/background_clear":
            scope = body.get("scope")
            if scope == "settings":
                if os.path.exists(LD.SET_BG_FILE):
                    try:
                        os.remove(LD.SET_BG_FILE)
                    except Exception:
                        pass
                send_json(self, {"ok": True})
                return
            if os.path.exists(LD.BG_FILE):
                try:
                    os.remove(LD.BG_FILE)
                except Exception:
                    pass
            d = LD.load_data()
            d["bg_image"] = ""
            LD.save_data(d)
            send_json(self, {"ok": True})
            return

        if p == "/api/import_roster":
            text = str(body.get("text") or "")
            groups = []
            for line in text.splitlines():
                line = line.strip()
                if not line:
                    continue
                if "|" in line:
                    line = line.split("|", 1)[1]
                for sep in ("，", "、", ";", "；"):
                    line = line.replace(sep, ",")
                parts = []
                for chunk in line.split(","):
                    parts.extend(chunk.split())
                members = [x.strip() for x in parts if x.strip()]
                if members:
                    groups.append(members)
            if not groups:
                send_json(self, {"ok": False, "error": "没读到任何名单"})
                return
            d = LD.load_data()
            d["rotation"]["groups"] = groups
            LD.save_data(d)
            send_json(self, {"ok": True, "groups": groups})
            return

        if p == "/api/export":
            kind = str(body.get("kind") or "all")
            d = LD.load_data()
            out = {"crdb": 1, "type": kind}
            if kind in ("roster", "all"):
                out["groups"] = d.get("rotation", {}).get("groups") or []
                out["base_date"] = d.get("rotation", {}).get("base_date", "")
                out["base_index"] = d.get("rotation", {}).get("base_index", 0)
            if kind in ("settings", "all"):
                out["settings"] = {
                    "class_name": d.get("class_name", ""),
                    "ui_text": d.get("ui_text", {}),
                    "time_slots": d.get("time_slots", []),
                    "check_time": d.get("check_time", ""),
                    "rule_code": d.get("rule_code", ""),
                    "grid": d.get("grid", []),
                    "grid_box": d.get("grid_box", {}),
                    "penalties": d.get("penalties", {}),
                    "faq": d.get("faq", []),
                    "rules": d.get("rules", []),
                    "web_pw": d.get("web_pw", ""),
                    "web_port": d.get("web_port", 25565),
                    "ui_theme": d.get("ui_theme", "dark"),
                    "win_mode": d.get("win_mode", "fullscreen"),
                    "win_size": d.get("win_size", "1280x800"),
                }
            send_json(self, {"ok": True, "kind": kind,
                             "data": json.dumps(out, ensure_ascii=False, indent=2)})
            return

        if p == "/api/template":
            kind = str(body.get("kind") or "roster")
            if kind == "roster":
                groups = [
                    ["A1", "A2", "A3", "A4", "A5"],
                    ["B1", "B2", "B3", "B4"],
                    ["C1", "C2", "C3", "C4", "C5"],
                    ["D1", "D2", "D3", "D4"],
                ]
                t = {"crdb": 1, "type": "roster", "groups": groups,
                     "base_date": datetime.date.today().isoformat(), "base_index": 1}
            else:
                d = LD.default_data()
                t = {"crdb": 1, "type": "settings", "settings": {
                    "class_name": d.get("class_name", ""),
                    "ui_text": d.get("ui_text", {}),
                    "time_slots": d.get("time_slots", []),
                    "check_time": d.get("check_time", ""),
                    "rule_code": d.get("rule_code", ""),
                    "grid": d.get("grid", []),
                    "grid_box": d.get("grid_box", {}),
                    "penalties": {},
                    "faq": [], "rules": [],
                    "web_pw": "1234", "web_port": 25565,
                    "ui_theme": "dark",
                    "win_mode": "fullscreen", "win_size": "1280x800",
                }}
            send_json(self, {"ok": True, "kind": kind,
                             "data": json.dumps(t, ensure_ascii=False, indent=2)})
            return

        if p == "/api/import_file":
            text = str(body.get("text") or "")
            kind = str(body.get("kind") or "")
            try:
                obj = json.loads(text)
            except Exception:
                obj = None
            if obj is None:
                # 兼容 .txt：一组一行
                lines = [x.strip() for x in text.splitlines() if x.strip()]
                groups = []
                for line in lines:
                    if "|" in line:
                        line = line.split("|", 1)[1]
                    for sep in ("，", "、", ";", "；"):
                        line = line.replace(sep, ",")
                    parts = []
                    for chunk in line.split(","):
                        parts.extend(chunk.split())
                    mem = [x.strip() for x in parts if x.strip()]
                    if mem:
                        groups.append(mem)
                if not groups:
                    send_json(self, {"ok": False,
                                     "error": "文件不是 JSON，也没读到名单"})
                    return
                d = LD.load_data()
                d["rotation"]["groups"] = groups
                LD.save_data(d)
                send_json(self, {"ok": True, "did": ["roster"]})
                return
            if not isinstance(obj, dict):
                send_json(self, {"ok": False, "error": "格式不对"})
                return
            d = LD.load_data()
            k = kind or str(obj.get("type") or "")
            did = []
            if k in ("roster", "all") and isinstance(obj.get("groups"), list):
                groups = []
                for g in obj["groups"]:
                    if isinstance(g, list):
                        mem = [str(x).strip() for x in g if str(x).strip()]
                        if mem:
                            groups.append(mem)
                if groups:
                    d["rotation"]["groups"] = groups
                    if obj.get("base_date"):
                        d["rotation"]["base_date"] = str(obj["base_date"])
                    if isinstance(obj.get("base_index"), int):
                        d["rotation"]["base_index"] = obj["base_index"]
                    did.append("roster")
            if k in ("settings", "all") and isinstance(obj.get("settings"), dict):
                s = obj["settings"]
                for key in ("class_name", "ui_text", "time_slots", "check_time",
                            "rule_code", "grid", "grid_box", "penalties",
                            "faq", "rules", "web_pw", "web_port", "ui_theme",
                            "win_mode", "win_size"):
                    if key in s:
                        d[key] = s[key]
                did.append("settings")
            if not did:
                send_json(self, {"ok": False, "error": "文件里没有可导入的内容"})
                return
            d = LD._migrate(d)
            LD.save_data(d)
            send_json(self, {"ok": True, "did": did})
            return

        if p == "/api/reset":
            d = LD.default_data()
            LD.save_data(d)
            send_json(self, {"ok": True})
            return

        send_json(self, {"error": "not found"}, 404)


HTML = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>CRDB 班级看板</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body { margin: 0; font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
  background: #111; color: #e6e6e6; }
.top { padding: 16px; font-size: 22px; font-weight: 700; border-bottom: 1px solid #333; }
.tabs { display: flex; gap: 4px; padding: 8px 16px; border-bottom: 1px solid #333; }
.tab { padding: 6px 14px; cursor: pointer; border: 1px solid #333; border-radius: 4px; }
.tab.on { background: #e6e6e6; color: #111; }
.page { padding: 16px; }
.row { padding: 6px 0; font-size: 18px; }
.dim { color: #888; font-size: 14px; }
.msg { padding: 4px 0; border-bottom: 1px solid #222; font-size: 15px; }
input, textarea { background: #1a1a1a; color: #e6e6e6; border: 1px solid #333;
  padding: 8px; border-radius: 4px; width: 100%; box-sizing: border-box; font-size: 15px; }
button { padding: 8px 18px; border: 1px solid #555; background: #222; color: #e6e6e6;
  border-radius: 4px; cursor: pointer; font-size: 15px; }
</style>
</head>
<body>
<div class="top" id="title">加载中…</div>
<div class="tabs">
  <div class="tab on" data-t="labor">劳动</div>
  <div class="tab" data-t="qa">问答</div>
  <div class="tab" data-t="board">留言板</div>
  <div class="tab" data-t="rules">规定</div>
</div>
<div class="page" id="page"></div>
<script>
let tab = 'labor'
document.querySelectorAll('.tab').forEach(function(el){
  el.onclick = function(){
    document.querySelectorAll('.tab').forEach(function(x){ x.classList.remove('on') })
    el.classList.add('on')
    tab = el.dataset.t
    load()
  }
})
async function api(p, opt){
  const r = await fetch(p, opt || {})
  return await r.json()
}
async function load(){
  const pg = document.getElementById('page')
  if (tab === 'labor') {
    const t = await api('/api/w/today')
    document.getElementById('title').textContent = (t.class_name || '') + ' · 今日扫地'
    let h = ''
    if (t.group_no) h += '<div class="dim">第 ' + t.group_no + ' 组</div>'
    const tk = t.tasks || {}
    ;['扫','拖','倒'].forEach(function(k){
      h += '<div class="row">' + k + '：' + ((tk[k] || []).join('，') || '—') + '</div>'
    })
    if (t.cleanup_tasks && t.cleanup_tasks.length) {
      h += '<div class="dim" style="margin-top:12px">大扫除</div>'
      t.cleanup_tasks.forEach(function(it){
        h += '<div class="row">' + it.task + '：' + (it.members || []).join('，') + '</div>'
      })
    }
    pg.innerHTML = h
  } else if (tab === 'qa') {
    const d = await api('/api/w/data')
    document.getElementById('title').textContent = (d.class_name || '') + ' · 问答'
    pg.innerHTML = (d.faq || []).map(function(x){
      return '<div class="row">' + x.q + '</div><div class="dim" style="margin-bottom:10px">' + x.a + '</div>'
    }).join('')
  } else if (tab === 'rules') {
    const d = await api('/api/w/data')
    document.getElementById('title').textContent = (d.class_name || '') + ' · 规定'
    pg.innerHTML = (d.rules || []).map(function(x){
      return '<div class="row">' + x.q + '</div><div class="dim" style="margin-bottom:10px">' + x.a + '</div>'
    }).join('')
  } else {
    document.getElementById('title').textContent = (await api('/api/w/data')).class_name || ''
    const m = await api('/api/w/messages')
    pg.innerHTML = m.messages.map(function(x){ return '<div class="msg">' + x + '</div>' }).join('')
      + '<div style="margin-top:14px"><textarea id="txt" rows="2" placeholder="写点留言…"></textarea>'
      + '<div style="margin-top:8px"><button onclick="send()">发送</button></div></div>'
  }
}
async function send(){
  const t = document.getElementById('txt').value.trim()
  if (!t) return
  await api('/api/w/msg', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ text: t })})
  document.getElementById('txt').value = ''
  load()
}
load()
setInterval(load, 30000)
</script>
</body>
</html>"""


def _web_send_json(handler, obj, code=200):
    raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    handler.send_response(code)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(raw)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    handler.wfile.write(raw)


class WebHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        u = urlparse(self.path)
        p = u.path
        if p == "/" or p == "/index.html":
            raw = HTML.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        if p == "/api/w/data":
            d = LD.load_data()
            _web_send_json(self, {
                "class_name": d.get("class_name", ""),
                "faq": d.get("faq") or [],
                "rules": d.get("rules") or [],
                "time_slots": d.get("time_slots") or [],
                "check_time": d.get("check_time") or "",
            })
            return
        if p == "/api/w/messages":
            _web_send_json(self, {"messages": LD.load_msgs()})
            return
        if p == "/api/w/today":
            import backend as BK
            tv = BK.today_view()
            keep = {}
            for k in ("class_name", "date", "is_sunday", "group_no", "group_total",
                      "tasks", "members", "cleanup_tasks", "is_penalty"):
                if k in tv:
                    keep[k] = tv[k]
            _web_send_json(self, keep)
            return
        _web_send_json(self, {"error": "not found"}, 404)

    def do_POST(self):
        u = urlparse(self.path)
        p = u.path
        if p == "/api/w/msg":
            n = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(n).decode("utf-8", "replace") if n else "{}"
            try:
                body = json.loads(raw)
            except Exception:
                body = {}
            text = str(body.get("text") or "").strip()
            if not text:
                _web_send_json(self, {"ok": False, "error": "内容为空"})
                return
            st = datetime.datetime.now().strftime("%m-%d %H:%M")
            LD.add_msg("[%s] %s" % (st, text), web=True)
            _web_send_json(self, {"ok": True, "messages": LD.load_msgs()})
            return
        _web_send_json(self, {"error": "not found"}, 404)




def main():
    port = 8791
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    host = "127.0.0.1"
    if "--lan" in sys.argv:
        host = "0.0.0.0"
    srv = ThreadingHTTPServer((host, port), Handler)
    print("CRDB2 backend on %s:%d" % (host, port))
    try:
        import threading
        wport = int(LD.load_data().get("web_port") or 25565)
        wsrv = ThreadingHTTPServer(("0.0.0.0", wport), WebHandler)
        threading.Thread(target=wsrv.serve_forever, daemon=True).start()
        print("CRDB2 web on 0.0.0.0:%d" % wport)
    except Exception as e:
        print("[web] start failed:", e)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()