<script setup>
</script>

<template>
  <div>
    <div class="crdb-fs mb-2">关于</div>
    <div style="height: 1px; background: var(--crdb-line)"></div>

    <div class="crdb-fs py-3">班级白板仪表</div>

    <div class="crdb-fs mt-2">仓库地址</div>
    <div class="crdb-fs" style="color: var(--crdb-accent); word-break: break-all">
      https://github.com/linghaoyi0318/ClassHub
    </div>

    <div class="crdb-fs mt-4">制作流程</div>
    <div class="crdb-fs leading-relaxed">
      V1.0 python+tkinter 六个页面(劳动/Q&A/留言板/规定/.dll/设置），轮换、分工成型。
    </div>
    <div class="crdb-fs leading-relaxed mt-1">
      V2.0 换引擎重写：Electron+Vue 3+Element Plus+Tailwind CSS，界面重做，数据层沿用V1.0Python后端。之后加:开屏动画、罚扫名单、周三大扫除、人员调换(重写）、点阵图(20x12)、背景图与透明度、深浅主题、可调字体大小、闹钟提醒、导出/导入/范本、网页端只读看板、托盘与自启动、窗口模式（窗口/无边框/全屏）。
    </div>

    <div class="crdb-fs mt-4">引擎与技术</div>
    <div class="crdb-fs leading-relaxed">界面层:Electron 33 +Vue 3 +Element Plus +Tailwind CSS，Vite 6打包</div>
    <div class="crdb-fs leading-relaxed">数据层：Python3</div>
    <div class="crdb-fs leading-relaxed">打包：electron-builder</div>
    <div class="crdb-fs leading-relaxed">网页端：Python进程（只读）</div>

    <div class="crdb-fs mt-4" style="color: var(--crdb-dim)">
      编写人员：凌豪忆　丛雨喵　｜　打包支持：大肥鱼（deepseek-v4-flash）
    </div>
  </div>
</template>