# 打不开？看这里

## 一、电脑上显示「无法启动 3D 渲染」

页面里的诊断如果写着 `WebGL2: false · WebGL1: false`，说明浏览器当前**完全关掉了 WebGL**，跟项目本身无关。

按顺序试：

### 1. 先彻底重启浏览器

GPU 进程崩溃后，Chrome 会把整段会话的 WebGL 关掉。关掉所有窗口**不等于**退出——任务管理器里结束所有 `chrome.exe` 再打开。

Windows 下可以双击仓库里的 `tools/reset-chrome-gpu.ps1`（右键「使用 PowerShell 运行」），它会结束 Chrome 并清理着色器缓存。

### 2. 看 `chrome://gpu`

地址栏输入 `chrome://gpu`，找到 **WebGL / WebGL2** 两行：

- `Enabled` → 正常
- `Disabled` / `Software only` → 继续第 3 步

### 3. 打开硬件加速

`chrome://settings/system` → 打开「**使用硬件加速时可用**」→ 点「重新启动」。

### 4. 兜底：允许软件渲染

`chrome://flags`：

- **WebGL** → `Default`
- **Override software rendering list** → `Enabled`

重启浏览器。极端情况下显卡驱动异常，软件渲染也能把画面跑起来（帧率会低）。

### 5. 如果是通过微信 / QQ 打开的

微信内置浏览器（WebView）默认经常禁用 WebGL。点右上角「**···**」→「**在浏览器中打开**」。

---

## 二、平板 / 手机上打不开

### 情况 A：页面能开，但显示「无法启动 3D 渲染」

同样是 WebGL 被关掉：

- **iPad**：用 Safari，不要在微信里打开
- **安卓平板**：用 Chrome，避免用系统自带浏览器或应用内 WebView
- 关掉浏览器的「省流量 / 极速模式」，某些省电模式会禁用 WebGL

### 情况 B：页面根本加载不出来

`github.io` 在国内网络下时通时断。两个办法：

1. 换个网络（手机热点 / 另一个 WiFi）再试
2. 用**单文件版**：到 [Releases](../../releases) 下载 `宇宙漫游-单文件版.html`，传到平板后直接用浏览器打开，不需要联网

---

## 三、还是不行

在错误页点「**复制诊断信息**」，把内容发到 issue 里。里面包含 WebGL 探测结果、渲染器名称、驱动版本和 User-Agent，足够定位问题。
