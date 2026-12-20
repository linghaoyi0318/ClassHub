# CRDB

教室白板上用的值日公示看板。

## 做什么的

每天轮到哪一组、谁扫地、谁拖地、谁倒垃圾、明天轮到谁，自动轮换

主要功能：

- 按组自动轮换（周日不排班）
- 扫 / 拖 / 倒 分工规则（py）可以自己在设置里改
- 人员调换（当天有效）
- 罚扫名单
- 周三大扫除
- 教室点阵图（20×12）
- 问答 / 留言板 / 规定
- 背景图、深浅主题、窗口模式
- 可调字体大小、背景透明度
- 打扫提醒闹钟
- 导出 / 导入 / 范本
- 首次使用引导（第一次启动设密码、看一遍页面）
- 启动时检查更新
- 网页端（局域网访问）

## 怎么跑

需要 Node 18+ 和 Python 3。

```bash
npm install
npm run dev            # 前端开发
```

打包：

```bash
npx vite build
npx electron-builder --win --x64 --config.win.target=dir
```

打包产物在 `release/win-unpacked/`。

## 数据存哪

`C:\Users\<用户名>\Classroom Dashboard\`

- `data.json` —— 全部配置
- `messages.txt` —— 留言
- `background.png` —— 背景图

## 技术栈

Electron + Vue 3 + Element Plus + Tailwind CSS，外加一个 Python 后端子进程。
