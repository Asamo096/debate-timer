import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', {
  state: () => ({
    toast: '',
    toastKind: 'info',
    /** 预览用的离线单 HTML 内容（非空即显示全屏预览浮层） */
    previewHtml: '',
    _timer: null,
    _previewBuilder: null
  }),
  actions: {
    notify(msg, kind = 'info') {
      this.toast = msg
      this.toastKind = kind
      if (this._timer) clearTimeout(this._timer)
      this._timer = setTimeout(() => {
        this.toast = ''
      }, 2600)
    },

    /** builder 由 TopBar 注入，用于「重新生成」时拿到最新工程 */
    registerPreviewBuilder(fn) {
      this._previewBuilder = fn
    },

    openPreview(html) {
      this.previewHtml = html
    },

    regeneratePreview() {
      if (this._previewBuilder) this.previewHtml = this._previewBuilder()
    },

    closePreview() {
      this.previewHtml = ''
    }
  }
})
