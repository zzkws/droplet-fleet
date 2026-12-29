# 水滴 · 五国舰阵 / Waterdrop — One vs 300

[电脑浏览器免费玩](https://droplet-fleet.zzkws.chatgpt.site/?utm_source=github&utm_medium=referral&utm_campaign=wd_m1&utm_content=readme) · [手机看 19 秒双机位](https://droplet-fleet.zzkws.chatgpt.site/shorts-zh?utm_source=github&utm_medium=referral&utm_campaign=wd_m1&utm_content=short17) · [中文操作说明](操作说明.md) · [开发笔记](制作与复测.md) · [测试记录](交付实测.md)

驾驶一枚长 3.5 米的镜面探测器，迎击地球轨道上的 300 艘战舰。你可以穿透整列巨舰、骤然折返，也可以停在航母甲板外，等第一架截击机弹射升空。五支编队都会试图阻止你。命中水滴的炮火只在镜面闪一下。

![水滴掠过地球上空，右侧是银色探测器](docs/menu.jpg)

**[Play free in a desktop browser](https://droplet-fleet.zzkws.chatgpt.site/?utm_source=github&utm_medium=referral&utm_campaign=wd_m1&utm_content=readme&lang=en) · [30-second guide and screenshots](https://droplet-fleet.zzkws.chatgpt.site/press)**

Pilot one mirrored probe through 300 warships, then replay the battle from a pursuing fighter’s camera. No install or account needed. Use a keyboard and mouse with WebGPU or WebGL 2. The game interface is in Simplified Chinese.

- Click the pale blue **进入舰阵** button. Tap **Space** for your first hit. Press **Q** to face the nearest ship, then tap **Space** again.
- For ten ships in one pass, start a fresh run, press **7** and hold **Shift** without turning. Hold the right mouse button to trace a route through up to eight targets.
- **I** toggles autopilot. **Esc** pauses. For reduced flashes, open **设置**. The game includes fast motion and AI-synthesized radio voices.

## 第一局

**电脑键鼠**　网页完整版免费，免安装、免注册。点「进入舰阵」，保持开场朝向，轻按一次空格。看到剩余 299 艘后按 Q 指向最近的舰，再点空格。

**手机看回放**　先看 B 站短片[《四发全中，谁先坠毁？》](https://www.bilibili.com/video/BV1tU2gzVEuh/)。上半屏看水滴，下半屏看 17 号机。再试试在[第 11 艘](https://droplet-fleet.zzkws.chatgpt.site/shorts-11#chain)找出连击差别，在[第 39 步](https://droplet-fleet.zzkws.chatgpt.site/shorts-39#order)看两艘舰的命中顺序。也可以看[实机短片《最后的呼叫》](https://droplet-fleet.zzkws.chatgpt.site/preview#last-call)。

**画一张航迹卡**　[选中一艘舰，保存战斗路线图](https://droplet-fleet.zzkws.chatgpt.site/route-zh?utm_source=github&utm_medium=referral&utm_campaign=wd_m1&utm_content=route)。可以先试内置示例。第 158 艘是美方 143 号舰。自己的 `.wdr` 文件只在当前浏览器读取，无需上传。

## 操作与回放

打开「新手试飞」学习操作，或点「进入舰阵」直接掌舵。开场处于悬停状态。鼠标拖动或方向键改变航向，W / S 调速，空格冲刺，X 急停，Z 直角转向，R 掉头。按 F 关闭追击辅助后可以瞄准两舰之间的空隙。画面有快速运动与短促闪光，可在设置中降低闪光、关闭特写和语音。

- 1 至 5 选择中、美、俄、英、法各队的目标。Q 指向最近舰，E 切到另一艘，按住右键划线指定贯穿路线。所有舰型和作战设定均为虚构。
- 选择「航母迎击」跟随美方 VX-31 离舰。V 在跟机与水滴之间切换，J 瞄准截击机，O 观察战区。I 可交给演示程序或接回操控，托管局单独统计。
- 结算后保存 .wdr 文件，在「战役档案」重看。按 0 开启自动导播，1 至 6 选机位，T 跳转关键时刻，空格暂停。按 R 将当前回放录为视频，格式随浏览器而定。

| 截击机随行 | 火力命中 |
| --- | --- |
| ![舰载机弹射后飞向舰群](docs/intercept.jpg) | ![火力被水滴弹开](docs/intercept-fire.jpg) |

**玩法实验**　[同样击破第 11 艘，为什么一局 ×1，另一局 ×11？](https://droplet-fleet.zzkws.chatgpt.site/combo-zh?utm_source=github&utm_medium=referral&utm_campaign=wd_m1&utm_content=combo) 看 28 秒实机，拖动时间尺试一试。

**单步回放**　[只按了一次句号，舰队怎么少了两艘？](https://droplet-fleet.zzkws.chatgpt.site/tide-zh?utm_source=github&utm_medium=referral&utm_campaign=wd_m1&utm_content=step) 在手机上点「前进 1 步」，放大找两处火光。两次命中相隔约 4.21 毫秒。[实机原图、采样表与复算脚本](docs/tide/README.md)

**回放实测**　18 号机停稳后，母舰在 293 毫秒时被击中，战机在 300 毫秒时记录失联。[双机位图解与复核脚本](docs/replay-timing/README.md) · [B 站 60 秒实机回放](https://www.bilibili.com/video/BV16J2MzsE6L/)

## 本地构建

安装 Node.js 22 或更高版本和 npm。仓库带有全部运行资源，无需另行申请服务密钥、下载模型或启动服务器。

```sh
git clone https://github.com/zzkws/droplet-fleet.git
cd droplet-fleet
npm ci
npm run build
```

双击生成的 `开始游戏.html` 即可离线游玩。右下角显示实际使用的 WebGPU 或 WebGL2。也可以运行 `python3 -m http.server 8080 --bind 127.0.0.1`，访问 [本机入口](http://127.0.0.1:8080/开始游戏.html)。地址末尾加 `?gl2` 可强制使用 WebGL2。

## 开发与验证

```sh
npm test
npm run test:release
npm run test:spacing
```

运行下面的实机测试需要已经安装桌面 Google Chrome 并构建过游戏。

```sh
npm run test:manual
node tests/lesson.cjs
node tests/realism.cjs --all
node tests/realism.cjs --all --gl2
npm run test:cinema
node tests/clear.cjs
```

- `src/` 包含驾驶、连续碰撞、舰船生成、编队、起降、贯穿、回放和界面。引擎使用 Three.js r180 的 WebGPURenderer。
- `assets/` 包含运行时网格、贴图、合成语音、示范战斗以及 Blender 生成与导出脚本。按[模型验收与重建步骤](tests/模型验收.md)生成四个可编辑的 Blender 工程。普通游戏构建不需要 Blender。
- `tests/` 包含物理、存档、导播、操控和浏览器实机测试。[五国造舰档案](五国造舰档案.md)列出舰型设计、公开参考和战术差异。
- 战绩、偏好和战斗记录留在本机。回放文件可以离线转移。网页和本地文件的浏览器存储彼此独立。

## 授权范围

本项目原创程序、构建与测试代码采用 [MIT 许可](LICENSE)。Three.js 保留[原有许可](THREE-LICENSE.txt)。模型、贴图、语音、示范战斗、画面以及基于教学样本的水滴剖面按[来源与许可](来源与许可.md)分别说明。公开源码不代表第三方素材被重新授权。原始提示的作者与本项目的改写见[分轮练习和调试笔记](制作与复测.md)。
