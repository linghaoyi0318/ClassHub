# -*- coding: utf-8 -*-
# CRDB 调试工具：连 CRDB 后端（8791），可模拟日期看排班
import json
import urllib.request
import urllib.error
import datetime
import calendar
import tkinter as tk
from tkinter import ttk, messagebox

BASE = "http://127.0.0.1:8791"
TOKEN = ""


# 不走系统代理（127.0.0.1 走代理会超时）
_NO_PROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def api(method, path, body=None):
    url = BASE + path
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, method=method,
                                 headers={"Content-Type": "application/json"})
    with _NO_PROXY.open(req, timeout=6) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


class App:
    def __init__(self, root):
        self.root = root
        root.title("CRDB 调试")
        root.geometry("760x560")

        top = ttk.Frame(root, padding=8)
        top.pack(fill="x")
        ttk.Label(top, text="配对码").pack(side="left")
        self.tk_var = tk.StringVar()
        ttk.Entry(top, textvariable=self.tk_var, width=10).pack(side="left", padx=4)
        ttk.Button(top, text="连接", command=self.connect).pack(side="left")
        self.status = ttk.Label(top, text="未连接")
        self.status.pack(side="left", padx=10)

        # 日期控制
        ctl = ttk.Frame(root, padding=8)
        ctl.pack(fill="x")
        ttk.Button(ctl, text="< 前一天", command=lambda: self.step(-1)).pack(side="left")
        self.day_var = tk.StringVar(value=datetime.date.today().isoformat())
        ttk.Entry(ctl, textvariable=self.day_var, width=12).pack(side="left", padx=4)
        ttk.Button(ctl, text="后一天 >", command=lambda: self.step(1)).pack(side="left")
        ttk.Button(ctl, text="设为今天", command=self.set_today).pack(side="left", padx=4)
        ttk.Button(ctl, text="恢复真实日期", command=self.reset).pack(side="left", padx=4)
        ttk.Button(ctl, text="应用", command=self.apply).pack(side="left", padx=4)

        mid = ttk.Frame(root, padding=8)
        mid.pack(fill="both", expand=True)

        # 日历
        left = ttk.Frame(mid)
        left.pack(side="left", fill="y")
        nav = ttk.Frame(left)
        nav.pack(fill="x")
        ttk.Button(nav, text="<<", width=3, command=lambda: self.move_month(-1)).pack(side="left")
        self.ym = ttk.Label(nav, text="")
        self.ym.pack(side="left", expand=True)
        ttk.Button(nav, text=">>", width=3, command=lambda: self.move_month(1)).pack(side="left")
        self.cal = ttk.Frame(left)
        self.cal.pack()
        self.cur = datetime.date.today().replace(day=1)
        self.draw_cal()

        # 右侧信息
        right = ttk.Frame(mid)
        right.pack(side="left", fill="both", expand=True, padx=8)
        self.info = tk.Text(right, width=44, height=20)
        self.info.pack(fill="both", expand=True)

        ttk.Button(root, text="刷新（看目前状态）", command=self.refresh).pack(pady=4)
        ttk.Button(root, text="看明天", command=self.show_tomorrow).pack(pady=2)

        pwf = ttk.Frame(root, padding=8)
        pwf.pack(fill="x")
        ttk.Label(pwf, text="新密码").pack(side="left")
        self.pw_var = tk.StringVar()
        ttk.Entry(pwf, textvariable=self.pw_var, width=12).pack(side="left", padx=4)
        ttk.Button(pwf, text="改密码", command=self.set_pw).pack(side="left")
        ttk.Button(pwf, text="清除密码（回到 1234）", command=self.clear_pw).pack(side="left", padx=4)
        self.root.after(300, self.refresh)

    def connect(self):
        global TOKEN
        TOKEN = self.tk_var.get().strip()
        if not TOKEN:
            messagebox.showwarning("提示", "请先在 CRDB 设置里点「调试」拿到配对码")
            return
        try:
            st = api("GET", "/api/debug/state?token=" + TOKEN)
            if st.get("ok"):
                self.status.config(text="已配对")
            else:
                self.status.config(text="配对失败")
        except Exception as e:
            self.status.config(text="连接失败" + str(e)[:30])

    def apply(self):
        if not TOKEN:
            return
        try:
            r = api("POST", "/api/debug/date?token=" + TOKEN, {"date": self.day_var.get()})
            self.refresh()
        except Exception as e:
            self.info.insert("end", "\n设日期失败: %s" % e)

    def reset(self):
        if not TOKEN:
            return
        try:
            api("POST", "/api/debug/date?token=" + TOKEN, {"date": ""})
            self.refresh()
        except Exception as e:
            pass

    def set_today(self):
        self.day_var.set(datetime.date.today().isoformat())
        self.apply()

    def step(self, d):
        try:
            dt = datetime.date.fromisoformat(self.day_var.get())
        except Exception:
            dt = datetime.date.today()
        self.day_var.set((dt + datetime.timedelta(days=d)).isoformat())
        self.apply()

    def move_month(self, d):
        y, m = self.cur.year, self.cur.month + d
        if m == 0:
            y -= 1
            m = 12
        if m == 13:
            y += 1
            m = 1
        self.cur = datetime.date(y, m, 1)
        self.draw_cal()

    def draw_cal(self):
        for w in self.cal.winfo_children():
            w.destroy()
        self.ym.config(text="%d年%d月" % (self.cur.year, self.cur.month))
        for i, wd in enumerate(["一", "二", "三", "四", "五", "六", "日"]):
            ttk.Label(self.cal, text=wd, width=4).grid(row=0, column=i)
        cal = calendar.Calendar()
        for r, wk in enumerate(cal.monthdatescalendar(self.cur.year, self.cur.month)):
            for c, d in enumerate(wk):
                if d.month != self.cur.month:
                    continue
                b = tk.Button(self.cal, text=str(d.day), width=3,
                              command=lambda dd=d: self.pick(dd))
                b.grid(row=r + 1, column=c)

    def pick(self, d):
        self.day_var.set(d.isoformat())
        self.apply()

    def set_pw(self):
        if not TOKEN:
            messagebox.showwarning("提示", "先配对")
            return
        v = self.pw_var.get().strip()
        if not v:
            messagebox.showwarning("提示", "新密码不能为空")
            return
        try:
            r = api("POST", "/api/debug/set_password?token=" + TOKEN, {"password": v})
            if r and r.get("ok"):
                messagebox.showinfo("提示", "密码已改为：" + v)
            else:
                messagebox.showerror("失败", str(r))
        except Exception as e:
            messagebox.showerror("失败", str(e))

    def clear_pw(self):
        if not TOKEN:
            messagebox.showwarning("提示", "先配对")
            return
        try:
            r = api("POST", "/api/debug/clear_password?token=" + TOKEN, {})
            if r and r.get("ok"):
                messagebox.showinfo("提示", "密码已清除，现在默认是 1234")
            else:
                messagebox.showerror("失败", str(r))
        except Exception as e:
            messagebox.showerror("失败", str(e))

    def show_tomorrow(self):
        self.info.delete("1.0", "end")
        try:
            t = api("GET", "/api/today")
        except Exception as e:
            self.info.insert("end", "连不上后端\n%s" % e)
            return
        tm = t.get("tomorrow") or {}
        self.info.insert("end", "明天：%s\n" % tm.get("date"))
        if tm.get("group_no"):
            self.info.insert("end", "第 %s 组\n" % tm.get("group_no"))
        tk_ = tm.get("tasks") or {}
        for k in ("扫", "拖", "倒"):
            self.info.insert("end", "%s：%s\n" % (k, "，".join(tk_.get(k, []) or [])))

    def refresh(self):
        self.info.delete("1.0", "end")
        try:
            t = api("GET", "/api/today")
        except Exception as e:
            self.info.insert("end", "连不上后端 %s\n%s" % (BASE, e))
            return
        self.info.insert("end", "后端日期：%s\n" % t.get("date"))
        if t.get("debug_date"):
            self.info.insert("end", "（已模拟到 %s）\n" % t["debug_date"])
        if t.get("is_sunday"):
            self.info.insert("end", "周日，无安排\n")
        elif t.get("group_no"):
            self.info.insert("end", "第 %s 组\n" % t.get("group_no"))
            tk_ = t.get("tasks") or {}
            for k in ("扫", "拖", "倒"):
                self.info.insert("end", "%s：%s\n" % (k, "，".join(tk_.get(k, []) or [])))
        if t.get("cleanup_tasks"):
            self.info.insert("end", "—— 大扫除 ——\n")
            for it in t["cleanup_tasks"]:
                self.info.insert("end", "%s：%s\n" % (it.get("task"), "，".join(it.get("members") or [])))


def main():
    root = tk.Tk()
    App(root)
    root.mainloop()


if __name__ == "__main__":
    main()
