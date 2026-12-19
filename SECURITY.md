# 安全使用与问题报告

## 私下报告

如发现安全问题，请在仓库的 **Security** 或 **Security and quality** 页面选择 **Report a vulnerability**，通过 GitHub 私下提交。如果该入口尚未启用，可在普通 Issue 中仅询问维护者的私下联系方式。请勿公开复现细节、地址、日志、令牌或密钥。

报告可包含受影响的版本或提交、预期行为、实际影响和使用合成数据的最小复现步骤。仅在自己控制的隔离环境中验证。

## 部署边界

- 蜜罐适合部署在独立、持续更新的主机上。限制它与管理网和生产系统的连通性。保留经过验证的第二个管理入口。
- 仅允许通过 SSH 隧道访问本地看板。不要将 18660 端口映射到公网、共享反向代理或局域网。不要关闭 SSH 主机密钥校验。
- 启动器应在可信设备上使用。不要转发链接、导出浏览器会话或将调试日志上传到公共服务。退出后关闭浏览器标签页并断开隧道。

## 日志和导出

`/var/log/ssh-sentry/events.log` 含来源 IP、端口、时间和提交的用户名。安装时日志和 `/opt/ssh-sentry/web.token` 均为 `root:sentryweb`、权限 `0640`。请勿把日常登录账号加入该组。日志写入进程使用独立账号，TCP 接收器使用动态用户。

定时器约每 5 分钟检查一次。默认每天或超过 4 MiB 时按检查结果轮转，保留最多 7 份历史文件，轮转时清理超过 7 天的历史文件。计时器停用、主机离线或备份均可能影响留存。请按实际需要限制留存，并核对备份策略。

默认别名便于统计，仍可以在同一服务进程内关联活动。持有有效会话的人可主动查看原值。不要将原始日志、截图、导出表格、主机配置和个人 SSH 文件加入仓库，也不要用真实事件制作公开演示。

## 更换凭据

若怀疑启动链接或会话泄露，立即断开隧道并重启看板服务，清除内存中的启动码和会话。若长期令牌可能泄露，请在可信的管理终端中轮换，并重启服务。以下操作适用于默认安装路径，不会在终端打印新令牌。

```sh
sudo python3 -I - <<'PY'
import grp, os, secrets, tempfile
from pathlib import Path

dest = Path('/opt/ssh-sentry/web.token')
with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as tmp:
    os.fchown(tmp.fileno(), 0, grp.getgrnam('sentryweb').gr_gid)
    os.fchmod(tmp.fileno(), 0o640)
    tmp.write((secrets.token_hex(32) + '\n').encode('ascii'))
os.replace(tmp.name, dest)
PY
sudo systemctl restart ssh-sentry-web.service
sudo systemctl is-active ssh-sentry-web.service
```

重新打开看板验证访问。若管理用 SSH 密钥或设备可能泄露，还需单独撤销相应授权、检查登录记录，并从可信环境恢复访问。
