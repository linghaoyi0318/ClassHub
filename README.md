# CRDB

教室白板上用的值日公示看板。

## 做什么的

每天轮到哪一组、谁扫地、谁拖地、谁倒垃圾、明天轮到谁，全自动轮换，
挂在教室白板上一整学年不用管。

主要功能：

- 按组自动轮换（周日不排班）
- 扫 / 拖 / 倒 的分工规则可以自己在设置里改
- 人员调换（当天有效）
- 罚扫名单（永久顺延轮换）
- 周三大扫除（独立名单）
- 教室点阵图（20×12，多图层）
- 问答 / 留言板 / 规定
- 背景图 + 透明度、深浅主题、字体大小可调
- 闹钟提醒、窗口模式、托盘与自启动
- 导出 / 导入 / 范本（JSON）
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

## 数据存在哪

`C:\Users\<用户名>\Classroom Dashboard\`

- `data.json` —— 全部配置
- `messages.txt` —— 留言
- `background.png` —— 背景图

## 技术栈

Electron + Vue 3 + Element Plus + Tailwind CSS，外加一个 Python 后端子进程。
