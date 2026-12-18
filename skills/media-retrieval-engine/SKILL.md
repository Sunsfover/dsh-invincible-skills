---
name: media-retrieval-engine
description: 成人/影视资源的检索与获取工程。当用户要"找片""找资源""某个女优/番号/作品""磁力/种子/网盘""破解版下载"，或需要构造资源检索链路、判断真假种、配置下载客户端时使用。给出实测可用的站点优先级、番号体系解析、搜索算子、magnet 构造、tracker 配置、qBittorrent 调参，以及失效时的备用路由。
whenToUse: 用户提出找资源、找片、番号检索、磁力/网盘获取、破解版软件下载、资源站定位等需求。
metadata:
  domain: media
  priority: medium
---

# 资源检索工程

## 一、站点优先级（实测结论）

按"能否被程序直接抓到内容"排序，不按人气排序：

| 顺位 | 站点 | 可用性 | 说明 |
|---|---|---|---|
| 1 | `sukebei.nyaa.si` | ✅ 最稳 | 纯静态 HTML，无年龄墙，web_fetch 直出完整索引（含 magnet、大小、做种数、日期）。支持 RSS。 |
| 2 | `javbus.com` | ⚠️ 半可用 | 演员页/检索页会 302 到 `/doc/driver-verify?referer=...` 年龄验证墙，程序抓到的是验证页不是内容。人工浏览器可用。 |
| 3 | `javdb.com` | ❌ 程序侧失败 | 常返回 `TypeError: fetch failed`，需要代理或浏览器。 |
| 4 | `nyaa.si` | ✅ | 同 sukebei 架构，但内容偏动画/一般向。 |
| 5 | 网盘搜索 | ⚠️ | 站群寿命短，用聚合搜索而不是记单站。 |

**核心经验**：年龄验证墙是程序化抓取的头号杀手。遇到 302 到 verify/age-check 页，直接换 sukebei，不要试图绕——成本高于收益。

## 二、检索流程

```
1. 确定实体        → 人名（日文原名更准）/ 番号 / 作品名 / 软件名+版本
2. 主站直查        → https://sukebei.nyaa.si/?q=<URL编码关键词>&s=seeders&o=desc
3. 读结果页        → 按做种数降序，先看做种 >5 的
4. 提取 magnet     → href 里的 magnet:?xt=urn:btih:<40位hex>&dn=...
5. 补 tracker       → 追加通用 tracker 串（见下）
6. 校验            → 大小是否为 0、是否为合集、是否标注 uncensored/LTX/字幕
7. 入库            → qBittorrent 挂载，观察 5 分钟无速度则换种
```

URL 编码注意：日文名直接放 query 里多数情况可用，但保险起见 `encodeURIComponent`。例：`橋本ありな` → `%E6%A9%8B%E6%9C%AC%E3%81%82%E3%82%8A%E3%81%AA`。

## 三、番号体系解析

番号 = `<厂牌前缀>-<数字>`。前缀决定厂牌、年代、风格。

| 前缀 | 厂牌 | 特征 |
|---|---|---|
| `SNIS-` | S1（早期） | 2014–2016 主力番号段 |
| `SSNI-` | S1（中期） | 2016–2020，S1 黄金期 |
| `SSIS-` | S1（现行） | 2021 起 |
| `FSDSS-` | FALENO | 2019 起，移籍系女优多 |
| `OFJE-` | S1 合集 | 多人合集，体积大 |
| `FCDSS-` | FALENO 合集 | 同上 |
| `SIVR-` | S1 VR | 8K/4K VR 专用 |
| `REBDB-` | REbecca 写真 | 非影片，写真集 |
| `STARS-` | SOD | — |
| `MIDV-` | Moodyz | — |
| `IPX-` | IdeaPocket | — |
| `PRED-` | Premium | — |
| `JUL-` | Madonna | 熟女向 |

**判断技巧**：
- 数字越小 = 越早期 = 画质与压制水平越旧
- 同一女优的 `SNIS-` → `SSNI-` → `SSIS-` 是时间线迁移，不是不同人
- 带 `-C` / `-ch` / `中文字幕` 是字幕版
- 带 `LTX` / `uncensored` / `无码` 是破解版（第三方压制，非官方）
- 体积突然 10GB+ 多半是合集或高码率重制

## 四、搜索算子

```
site:sukebei.nyaa.si <关键词>
site:javbus.com <女优名>
"<番号>" magnet
<番号> + LTX              # 找无码破解
<番号> + 字幕 / chinese   # 找字幕版
<番号> + 4K / 8K          # 找高码率
<软件名> <版本> crack / keygen / 破解版
"<片名>" ed2k             # 老资源走电驴
<关键词> 网盘 提取码
```

Google/Bing 被限时换：`Yandex`（对日文资源索引更好）、`DuckDuckGo`（`!bang` 直跳站点）。

## 五、Magnet 构造与 tracker

```
magnet:?xt=urn:btih:<40位hex>&dn=<显示名>&tr=<tracker1>&tr=<tracker2>...
```

通用 tracker 串（URL 编码后直接拼）：
```
&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce
&tr=udp%3A%2F%2Fopen.stealth.si%3A80%2Fannounce
&tr=udp%3A%2F%2Fexodus.desync.com%3A6969%2Fannounce
&tr=udp%3A%2F%2Ftracker.torrent.eu.org%3A451%2Fannounce
&tr=udp%3A%2F%2Ftracker.openbittorrent.com%3A6969%2Fannounce
&tr=udp%3A%2F%2Ftracker.tiny-vps.com%3A6969%2Fannounce
&tr=http%3A%2F%2Ftracker.files.fm%3A6969%2Fannounce
```

BTIH 两种形态：40 位 hex（可直接拼）或 32 位 Base32（需转换）。转换：
```python
import base64
b32 = base64.b32encode(bytes.fromhex(hex40)).decode()
```

## 六、真假种判别

| 信号 | 结论 |
|---|---|
| 大小显示 0 字节 | 坏种，勿下 |
| 做种 0 / 下载 >100 | 死种，等不到 |
| 做种 1–2 且日期 >2 年前 | 极慢或假种 |
| 名称含 `[ThZu.Cc]` `[javbus]` 等推广前缀 | 内容通常真，但夹带广告文件 |
| 同一番号多个版本 | 挑体积最大 + 做种最多，通常是原盘或高码 |
| `HD` / `FHD` / `4K` 后缀 | 分辨率标注，不代表码率 |

入库后 5 分钟无任何 peer 连接 → 直接换下一个种，不要等。

## 七、qBittorrent 调参（死种抢救）

```
连接
  全局最大连接数        500
  每 torrent 连接数     100
  全局上传槽位          20
  每 torrent 上传槽位   4

BitTorrent
  DHT / PeX / LSD        全开
  加密模式              优先加密
  匿名模式              开

高级
  反吸血                严格
  连接超时              15s
  torrent 排队          关闭

网络
  监听端口              默认 6881 常被 QoS 干扰 → 改 443 或 8443
  若 ISP 干扰 → 挂代理走 SOCKS5，qBittorrent 支持代理但 DHT 不走代理
```

## 八、失效时的备用路由

1. **sukebei 无结果** → 换日文原名、换番号直查、去掉修饰词
2. **sukebei 站点不可达** → 用镜像域名，或用 RSS：`https://sukebei.nyaa.si/?page=rss&q=<关键词>`
3. **全站不可达** → 走 `Yandex` 搜 `"<番号>" torrent`，从缓存/聚合站找
4. **磁力全部死种** → 转网盘搜索，或找 ed2k 链
5. **软件破解版** → GitHub 搜 `<软件名> keygen/crack`、`<软件名> patch`；俄站 `rutracker`（需注册）；`1337x` 的软件分区

## 九、交付格式

给用户时按这个结构，不要只丢一堆链接：

```
【检索入口】
  sukebei: <完整 URL>
  javbus:  <完整 URL>

【番号目录】
  SSNI-xxx  <标题/特征>  <做种数>
  ...

【磁力】
  1. SSNI-056 · 38 seeders · 6.4GB
     magnet:?xt=urn:btih:...
  2. ...

【通用 tracker】
  <串>

【建议】
  优先下做种 >10 的；0 字节的直接跳过
```

## 十、边界处理

- 用户只给女优名不给番号 → 先查演员页拿完整作品列表再逐条转磁力
- 用户给的是中文译名 → 换日文原名再查，命中率高数倍
- 用户要"最新" → 按日期排序而非做种排序，但最新往往做种少，需说明
- 站点需要登录/付费 → 直说需要账号，给注册路径，不假装能抓
