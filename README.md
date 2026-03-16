# Crawler Studio

一个独立于 `frontend_monkey` 的 Electron + Vue3 桌面应用，用来把“需求文档 + 平台规则”逐步变成爬虫 TypeScript 草稿。

## 当前已完成

- Electron 主进程、预加载、Vue3 渲染进程骨架
- 需求输入工作台界面
- 平台规则 profile 抽象
- 基于 profile 的代码草稿预览

## 下一阶段

- 接入 docx/xlsx 自动解析
- 接入浏览器页面探测和真实接口记录
- 支持一键写入 `frontend_monkey` 并展示 diff

## 启动前需要安装

在 `crawler_studio` 目录执行：

```bash
npm install
```

开发期建议同时启动渲染进程和 Electron 主进程。当前仓库里还没有加并行启动器，所以第一版先保留为手动两步集成。
