/*!
 * 今天吃啥子 · 部署配置
 *
 * 本地预览：保持下面两项为空，直接打开就是“本地演示模式”，数据存在本机浏览器。
 * 公网部署：在腾讯云开发控制台创建环境后，把环境 ID 和 Publishable Key 填进来。
 *
 * envId:      云开发环境 ID，形如 menu-8g0xxxxx
 * accessKey:  云开发 / API Key 配置里生成的 Publishable Key（可以公开在前端）
 * region:     环境地域，上海填 ap-shanghai
 */
window.MENU_CONFIG = {
  envId: '',
  accessKey: '',
  region: 'ap-shanghai',
  functionName: 'menuApi',
  version: '1.0.0'
};
