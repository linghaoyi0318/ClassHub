import { ref } from 'vue'

// 热更新状态放模块级，切页不丢
export const upd = ref({
  stage: '',      // '' | downloading | extracting | done | error
  pct: 0,
  text: '',
  err: '',
  file: ''
})
let wired = false

export function wireUpdateEvents() {
  if (wired) return
  wired = true
  if (!window.crdb) return
  if (window.crdb.onUpdateProgress) {
    window.crdb.onUpdateProgress((done, total) => {
      if (total > 0) {
        upd.value.pct = Math.min(100, Math.round(done / total * 100))
        upd.value.text = `已下载 ${(done / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`
      } else {
        upd.value.text = `已下载 ${(done / 1048576).toFixed(1)} MB`
      }
    })
  }
}

export async function runUpdate(list) {
  wireUpdateEvents()
  const u = upd.value
  u.stage = 'downloading'
  u.pct = 0
  u.text = '正在连接镜像…'
  u.err = ''
  // 探测通过的源排前面
  const ordered = list.slice().sort((a, b) => Number(b.ok !== false) - Number(a.ok !== false))
  let r = null
  for (const src of ordered) {
    u.text = `正在连接 ${src.name}…`
    r = await window.crdb.updateDownload(src.url)
    if (r && r.ok) break
    u.err = (r && r.err) || '下载失败'
  }
  if (!r || !r.ok) { u.stage = 'error'; return }
  u.stage = 'extracting'
  u.pct = 100
  u.text = '下载完成，正在替换文件并重启…'
  const ap = await window.crdb.updateApply(r.file)
  if (!ap || !ap.ok) {
    u.stage = 'error'
    u.err = (ap && ap.err) || '更新失败'
    return
  }
  u.stage = 'done'
}
