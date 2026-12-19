# 第三方数据与署名

仓库根目录的 [MIT 许可](LICENSE) 适用于本项目的原创代码。下列数据、地图和上游许可文件保留各自的许可和署名。分发项目或其中的离线索引时，请一并保留对应的来源、修改说明和许可信息。

## DB-IP Lite

[IP Geolocation by DB-IP](https://db-ip.com/) · [知识共享署名 4.0 国际许可（CC BY 4.0）](https://creativecommons.org/licenses/by/4.0/)

| 上游数据 | 随附文件 | 处理方式 |
| --- | --- | --- |
| [IP to Country Lite](https://db-ip.com/db/download/ip-to-country-lite)，2026 年 12 月 | `dashboard/geo/geo.bin` | 将 IPv4 和 IPv6 地址范围转换为紧凑的离线国家和地区索引 |
| [IP to City Lite](https://db-ip.com/db/download/ip-to-city-lite)，2026 年 12 月 | `dashboard/geo/cities.bin`、`dashboard/geo/labels.json` | 筛选所需地区，整理部分中文地名并分离地址范围与名称，用于补充省市信息 |

看板页脚保留 DB-IP 的可点击署名。国家和地区的中文显示名称及参考点来自项目内的 `places.json` 映射，参考点不代表访问者的准确坐标。可使用 [build_geo.py](dashboard/geo/build_geo.py) 和经过校验的 Country Lite CSV 压缩文件重建国家索引，该脚本不生成城市索引。

## ip2region

`dashboard/geo/china.json.gz` 基于 [ip2region 在固定版本中的公开地址表](https://github.com/lionsoul2014/ip2region/tree/5d332dc7febf9800358ad8e3490903fdd573cc11/data)，使用 IPv4 和 IPv6 的中国地址段，去除运营商字段，规范部分行政区名称，并添加省级参考点。

仓库保留[版本及修改记录](dashboard/geo/IP2REGION-SOURCE.txt)和[上游完整许可](dashboard/geo/IP2REGION-LICENSE.md)。上游项目列出 Apache-2.0 与 MIT 双许可，允许择一使用。此处说明仅涉及该公开仓库中的资料，不涵盖其他商业数据产品。

## Natural Earth

[Made with Natural Earth](https://www.naturalearthdata.com/) · [公共领域说明](https://www.naturalearthdata.com/about/terms-of-use/)

`dashboard/world.json` 包含简化后的世界轮廓和省级边界。世界底图来源为 [Natural Earth 1:110m Admin 0 – Countries](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/)。图形经简化和坐标转换后用于统计示意，无法用于精确边界或个人位置判断。
