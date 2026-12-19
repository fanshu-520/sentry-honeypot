# Sentry Honeypot · 蜜罐观测台

在独立 Linux 主机上观察 SSH 登录尝试和 TCP 连接。看板通过 SSH 隧道在本机浏览器打开，使用随仓库提供的地理索引绘制分布图。运行时只需系统组件和 Python 标准库，无需接入在线 IP 查询服务。

| 端口 | 用途 | 记录内容 |
| --- | --- | --- |
| TCP 22 | 使用独立主机密钥的 SSH 蜜罐，拒绝所有登录 | 连接时间、来源地址和端口、尝试用户名 |
| TCP 23、3389、6379 | 仅接收 IPv4 连接，立即断开 | 时间、来源地址及两端端口，不读取载荷 |
| TCP 18660 | 本机回环地址上的中文看板 | 统计接口需要鉴权，禁止对公网开放 |

## 先做离线检查

在仓库根目录执行以下命令。测试使用文档示例地址、合成事件和内存中的请求，不需要管理员权限，不会启动监听或连接主机。

```sh
python3 -B -m unittest discover -s tests -v
```

## 首次部署

部署脚本面向全新的 Ubuntu 24.04 主机，依赖 systemd、OpenSSH Server、Python 3、logrotate、iproute2 和 util-linux。仅在你有权管理的独立主机上运行。不要与生产服务共用一台主机。

1. 确认管理 SSH 已迁离 22 端口。从第二个终端验证管理入口可用，保留云控制台等独立恢复通道。
2. 保持公网入站规则关闭。确认表中端口均空闲，离线地理文件完整，检查过本地部署脚本和系统服务定义。
3. 在仓库根目录执行以下命令。

```sh
sudo bash deploy/install.sh
sudo systemctl is-active ssh-sentry.service sentry-tcp.socket sentry-tcp.service ssh-sentry-web.service ssh-sentry-rotate.timer
sudo ss -lntp
```

安装会创建 `sentryweb` 和 `sentrylog` 两个系统账号、独立 SSH 主机密钥、随机看板令牌、日志目录及 systemd 单元，随后启动服务。它不会迁移管理 SSH 或修改防火墙。脚本只用于首次安装，发现已有文件、账号或端口占用时会停止。中断后请先核对已创建的资源。

核对监听进程与地址后，再按需要开放蜜罐端口。管理入口仅允许可信来源。停用前先关闭蜜罐入站规则，以免其他进程以后接管这些公开端口。

## 在 Windows 打开看板

使用与服务端同一版本的启动器。准备好 Windows OpenSSH 客户端，在本机 SSH 配置中创建 `honeypot-admin` 别名，填入自己的主机、管理端口、账号和私钥路径。通过可信渠道核验主机指纹，确认可以使用密钥登录。

启动器需要远端账号以非交互方式执行 `sudo -n cat /opt/ssh-sentry/web.token`。如需设置 sudo 授权，请将权限限定为读取这一个文件的完整命令。不要把令牌复制到项目目录或命令行。

- 双击 [HoneyPot.cmd](tools/HoneyPot.cmd)，保留隧道窗口。用完后关闭看板，在窗口中按回车断开。
- 只检查隧道和看板时，在仓库根目录运行以下命令。使用其他 SSH 别名时替换 `-Target` 参数。

```powershell
.\tools\HoneyPot.ps1 -Target honeypot-admin -Mode Check
```

启动器通过隧道申请一次性启动码，有效期 60 秒。页面从 URL 片段读取并清除启动码，换取最长 8 小时的标签页会话。会话失效后重新启动即可。请勿分享启动链接、控制台记录或浏览器存储内容。

## 读懂数据

- 可按最近 1、6、24 小时、目标端口和地区筛选。时间使用 UTC+8，每 15 秒刷新。看板最多统计 60,000 条连接，详情、搜索和 CSV 限于当前筛选下最近 1,000 条。
- 每条记录到用户名的 SSH 连接计为一次登录尝试。正常测试也会计入连接总数。离线地理数据只能估计来源地区，地图点表示区域参考位置。
- 三个额外 TCP 端口合计每秒最多记录 40 条。日志过大时记录会暂缓，日志轮转及高负载可能使结果偏低。
- 统计接口、页面和 CSV 默认用临时别名表示 IP 与用户名。别名在看板服务重启后变化。点击右上角眼睛图标可在当前页面查看原值，导出原值前会再次确认。即使使用别名，时间、端口和属地仍可能关联到具体活动。

原始日志留在服务器，仍含来源地址和尝试用户名。有关日志留存、权限、凭据轮换和私下报告问题的说明，见 [SECURITY.md](SECURITY.md)。

## 许可与数据来源

原创代码采用 [MIT 许可](LICENSE)。离线数据及地图分别遵循各自的许可与署名要求，详见 [第三方声明](THIRD_PARTY_NOTICES.md)。地理索引不会自动更新。

[IP Geolocation by DB-IP](https://db-ip.com/) · [ip2region](https://github.com/lionsoul2014/ip2region) · [Natural Earth](https://www.naturalearthdata.com/)
