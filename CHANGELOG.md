# 版本 1.1.7

> [!new] 默认折叠 Callout 悬浮展开
> - 阅读模式和实时预览模式下，鼠标停留在 `[!类型]-` 标题上可原地预览，移出自动收起。
> - 支持嵌套、点击保持展开、Esc 退出和选中文字时暂停收起。可分别设置模式、延迟和动画。

# 版本 1.1.6

> [!fix] 深浅色默认回显、多弹窗样式与加载健壮性
> - 修复深/浅色单独配色下重置非当前模式颜色时色盘回显错误的问题。
> - 修复同时打开多个独立弹窗时自定义样式表丢失的问题。
> - 优化仅修改颜色时跳过不必要的全量图标 DOM 扫描，并在关闭检测开关或加载失败时防止误写入自定义列表与 API 永久挂起。

# 版本 1.1.5

> [!fix] 核心稳定性与搜索体验全面修复
> 修复深浅色配色编辑、自定义 Callout 重命名/创建、样式解析器热更新、搜索跨列筛选与排除语法、插入模板边界与构建脚本等多项问题。

# 版本 1.1.4

> [!fix] 色板样式优先级
> 提升色板圆点背景色优先级以覆盖默认按钮样式。

# 版本 1.1.3

> [!fix] 图标生效与内置色板升级
> 修复改色/改图标互相覆盖问题，同步刷新已打开笔记中的 Callout 图标，并升级 27 款可视化色板。

# 版本 1.1.2

> [!fix] 适配 Obsidian 1.15 颜色格式
> 兼容读写 Obsidian 1.15 标准 CSS `--callout-color` 与旧版 RGB 三元组，优化编辑页预览与返回交互。

# 版本 1.1.1

> [!new] 导出 Callout CSS
> 现在可以用按钮复制你的 Callout 样式修改。

> [!fix] Callout 预览
> 预览功能已恢复。
>
> 感谢 [**@alythobani**](https://github.com/alythobani)！

> [!fix] 设置面板（移动端）
> 位置已微调，以适配新版 Obsidian 移动端布局。

# 版本 1.1.0

> [!new] 插件内更新日志
> 可以直接在插件内查看变更和新功能。

> [!new] 插入 Callout
> 不再需要手动输入 Callout。现在可以直接从“管理 Callout”面板插入。
>
> 感谢 [**@decheine**](https://github.com/decheine)！

> [!new] 颜色下拉菜单
> 可以从下拉菜单选择颜色，不必记忆颜色值。
>
> 感谢 [**@decheine**](https://github.com/decheine)！

> [!new] 重命名 Callout
> 现在可以重命名自定义 Callout。

> [!fix] 更稳健的 Callout 检测
> Callout Manager Local 现在可以在各平台和版本上检测 Obsidian Callout，不再依赖备用列表。

> [!fix] Completr 集成
> 现在可以使用 [Completr](obsidian://show-plugin?id=obsidian-completr) 自动补全 Callout。

# 版本 1.0.1
首次发布到 Obsidian 社区插件市场。
