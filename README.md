# 蜜罐观测台

面向自管 Linux 服务器的低交互蜜罐。中文看板在本机浏览器中通过 SSH 隧道访问。运行时使用 Python 标准库、OpenSSH、systemd 和随仓库提供的离线地理索引。

| TCP 端口 | 行为 |
| --- | --- |
| 22 | 使用独立主机密钥的 SSH 实例，拒绝所有用户，记录连接与尝试用户名 |
| 23、3389、6379 | 仅接收连接、记录时间和地址端口、立即关闭。进程使用动态用户和隔离网络，不读取载荷 |
| 18660 | 仅在 IPv4 回环地址提供看板，数据接口需要访问令牌 |

## 部署到独立主机

面向 Ubuntu 24.04 和 systemd。脚本只用于首次部署，不会迁移管理 SSH、修改安全组或自动清理已有安装。请先确认有可用的独立管理入口，管理 SSH 已迁离 22，且四个蜜罐端口和网页端口空闲。保留云控制台恢复通道。使用标准 OpenSSH 服务和系统默认的非特权目录布局。

在仓库根目录运行以下命令。

```bash
python3 -B -m unittest discover -s tests -v
sudo bash deploy/install.sh
sudo systemctl status ssh-sentry sentry-tcp ssh-sentry-web
```

安装脚本使用系统已安装的 openssh-server、python3、logrotate、iproute2 和 util-linux。先验证各端口的进程归属，再根据需要开放蜜罐端口。不要把网页端口开放到公网。停用蜜罐前应先关闭对应公网规则，以免后来占用这些端口的真实服务被意外公开。

## 在 Windows 查看

在本机 OpenSSH 配置中定义名为 `honeypot-admin` 的别名，填写自己的管理服务器、账号、端口和私钥路径。先核验服务器主机指纹并确认可使用密钥登录。启动器需要远端账号能够以非交互方式读取 `/opt/ssh-sentry/web.token`，可仅授权该文件的 sudo cat 命令。

双击 `tools/HoneyPot.cmd`，保持隧道窗口打开。启动器将令牌放在浏览器 URL 片段中，页面会立即清理该片段。不要分享启动链接或控制台记录。使用其他 SSH 别名时可先检查隧道。

```powershell
.\tools\HoneyPot.ps1 -Target my-admin -Mode Check
```

## 日志与统计

- 通过地图和端口筛选最近 1、6、24 小时的连接。境外按国家或地区显示，国内按省级行政区聚合，事件、详情与 CSV 提供可用的城市信息。归属地是估计值。两套库存在分歧时单独提示。
- 登录尝试表示连接中记录到了用户名。普通探测和人工测试也会计入连接总数。不要据此直接认定入侵。
- 服务读取 `/var/log/ssh-sentry/events.log` 和轮转文件。时间窗口最多统计最近 60,000 条，明细与 CSV 最多 1,000 条。额外三个 TCP 端口合计限速每秒记录 40 条，日志过大时会暂缓写入。实际保留范围取决于流量和轮转。
- 隐藏 IP 可对页面与导出中的地址脱敏。原始日志和认证后的接口仍含来源信息，须限制访问，导出文件不得入库。

## 数据与许可

[DB-IP Country Lite](https://db-ip.com/db/download/ip-to-country-lite) 和 [City Lite](https://db-ip.com/db/download/ip-to-city-lite) 使用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。保留 [IP Geolocation by DB-IP](https://db-ip.com/) 署名。仓库收录 2026 年 12 月的公开地址范围索引，已做范围转换、地区筛选和部分中文地名规范化。地理索引不自动更新。国家索引可通过 dashboard/geo/build_geo.py 从校验过的 CSV 重建。

省市库使用 [ip2region](https://github.com/lionsoul2014/ip2region) 的国内子集，版本和许可见 dashboard/geo 中的 IP2REGION 文件。省界与世界底图基于 [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) 公共领域数据简化，仅供统计展示。

## 仓库边界

此仓库包含通用部署模板、服务程序、静态页面、公开地理数据和合成测试。生产日志、截图、真实服务器配置、管理端口策略、云凭据、私钥、主机指纹和实际网页令牌均单独留在部署环境中。
