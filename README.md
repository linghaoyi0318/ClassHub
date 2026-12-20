# CRDB

教室白板上用的值日公示看板。

## 做什么的

每天轮到哪一组、谁扫地、谁拖地、谁倒垃圾、明天轮到谁，自动轮换，挂在教室白板上一整学年不用管。

主要功能：

- 按组自动轮换（周日不排班）
- 扫 / 拖 / 倒 分工规则（Python）可以在设置里自己改
- 人员调换（当天有效）
- 罚扫名单（设置日期后顺延轮换）
- 周三大扫除
- 教室点阵图（20×12，支持多图层）
- 问答 / 留言板 / 规定
- 背景图、深浅主题、窗口模式（窗口 / 无边框 / 全屏）
- 可调字体大小、背景透明度
- 打扫提醒闹钟
- 导出 / 导入 / 范本
- 首次使用引导（第一次启动设密码、看一遍页面）
- 启动时检查更新（读取 GitHub Releases）
- 网页端（局域网只读看板）
- 托盘 / 开机自启动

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

打包产物在 `release/win-unpacked/`，双击 `CRDB.exe` 即可。

## 数据存哪

`C:\Users\<用户名>\Classroom Dashboard\`

- `data.json` —— 全部配置（名单、规则、设置、密码哈希）
- `messages.txt` —— 留言
- `background.png` —— 背景图

删掉这个文件夹就等于恢复到全新状态，下次启动会重新走引导。

## 目录结构

```
backend.py         后端 API（Python，监听 127.0.0.1:8791）
local_data.py      数据层：轮换、分工、读写
 electron/
  main.js          主进程：窗口 / 托盘 / 自启动 / 拉起后端
  preload.js       桥接
 src/
  App.vue          主界面
  pages/           劳动、Q&A、留言板、规定、设置、关于
  components/      点阵图编辑器、人员调换、引导/更新弹窗
  api.js           后端接口封装
```

## 数据格式

- `data.json` 里的 `rotation.groups` 是 8 组名单，`base_date` / `base_index` 决定从哪天哪组开始轮。
- 仓库里 `local_data.py` 的默认名单是占位数据（A1、A2…），第一次启动引导会引导你换成自己的班级名单。
- 管理员密码不写死在源码里，存在 `data.json` 的 `admin_hash`（盐 + SHA256）。

## 技术栈

Electron + Vue 3 + Element Plus + Tailwind CSS，外加一个 Python 后端子进程。
