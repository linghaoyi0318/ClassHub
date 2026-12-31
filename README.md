# CRDB · Classroom Dashboard

教室白板上用的值日公示看板。**当前版本 v2.7.2**。

## 做什么的

每天轮到哪一组、谁扫地、谁拖地、谁倒垃圾、明天轮到谁，自动轮换，挂在教室白板上一整学年不用管。

主要功能：

- 按组自动轮换（周日不排班）
- **随机分工**：每天按日期算种子洗牌，同一天结果固定、跨天/跨组自动变
- 扫 / 拖 / 倒 分工规则（Python）可以在设置里自己改
- 人员调换（当天有效）
- 罚扫名单（设置日期后顺延轮换）
- 周三大扫除（5 组 × 3 列，按周轮）
- 教室点阵图（20×12，支持多图层）
- 问答 / 留言板 / 规定
- 背景图、深浅主题、窗口模式（窗口 / 无边框 / 全屏）
- 可调字体大小、背景透明度
- 打扫提醒闹钟
- 导出 / 导入 / 范本
- 首次使用引导（第一次启动设密码、看一遍页面）
- 主动检查更新（多镜像源，自动选最快的）
- **网页端**（只读看板，留言板可写，监听 25565）
- **内嵌内网穿透**（樱花 frp）
- **调试工具**（`CRDB-Debug.exe`，配对码连接，可模拟日期看排班）
- 托盘 / 开机自启动

## 怎么跑

要 Node 18+ 和 Python 3。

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

（现在 GitHub Actions 也会在推 main 和打 tag 时自动打包发到 Release，见 `.github/workflows/build.yml`）

## 数据存哪

`C:\Users\<用户名>\Classroom Dashboard\`

- `data.json` —— 全部配置（名单、规则、设置、密码哈希）
- `messages.txt` —— 留言
- `background.png` —— 背景图

删掉这个文件夹就等于恢复到全新状态，下次启动会重新走引导。

**默认密码是 `1234`**。没设过密码就直接输 1234；如果密码进不去（旧版盐不同），用 `CRDB-Debug.exe` 配对后可以清除密码回到 1234。

## 目录结构

```
backend.py         后端 API（Python，127.0.0.1:8791）+ 内置网页端（0.0.0.0:25565）
local_data.py      数据层：轮换、分工、读写
crdb_debug.py      调试工具（tkinter，单独打成 CRDB-Debug.exe）
electron/
  main.js          主进程：窗口 / 托盘 / 自启动 / 拉起后端 / frp
  preload.js       桥接
src/
  App.vue          主界面
  pages/           劳动、Q&A、留言板、规定、设置、关于
  components/      点阵图编辑器、人员调换、引导/更新弹窗、调试配对
  api.js           后端接口封装
frp/               樱花穿透 frpc.exe + 使用说明
```

## 数据格式

- `data.json` 里的 `rotation.groups` 是 8 组名单，`base_date` / `base_index` 决定从哪天哪组开始轮。
- 仓库里 `local_data.py` 的默认名单是占位数据（A1、A2…），第一次启动引导会引导你换成自己的班级名单。
- 管理员密码不写死在源码里，存在 `data.json` 的 `admin_hash`（盐 + SHA256）。

## 开发历程

- 12-12 草稿、V0.5
- 12-13 V1.0 测试成功
- 12-15 分工放大、开屏动画、修 .dll 白屏
- 12-19 建 GitHub 仓库、大扫除分组、导入导出、关于页
- 12-20 劳动界面、人员调换、罚扫名单、透明度、字体、闹钟
- 12-25 点阵图图层、新手引导
- 12-26 检查更新、内网穿透、大扫除配置、调试工具、网页端
- 12-26 V2.5 → V2.6 → V2.7 → V2.7.1 → V2.7.2

## 技术栈

Electron + Vue 3 + Element Plus + Tailwind CSS，外加一个 Python 后端子进程。
