/**
 * DeepAgent 前端入口
 * 使用 Lit + Web Components + Shoelace + Signal 最佳实践
 * 参考 web.txt
 */

// 导入入口组件（会自动加载子组件）
import './components/chat-app.js';

// 配置 marked
if (typeof marked !== 'undefined') {
    marked.setOptions({
        highlight: function(code, lang) {
            if (lang && typeof hljs !== 'undefined' && hljs.getLanguage(lang)) {
                return hljs.highlight(code, { language: lang }).value;
            }
            if (typeof hljs !== 'undefined') {
                return hljs.highlightAuto(code).value;
            }
            return code;
        },
        breaks: true,
        gfm: true
    });
}

// 配置 Mermaid
if (typeof mermaid !== 'undefined') {
    mermaid.initialize({
        startOnLoad: false,
        theme: 'dark',
        securityLevel: 'loose'
    });
}

console.log('[DeepAgent] App initialized with Shoelace + Lit');
