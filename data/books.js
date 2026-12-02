/* 四书基础信息：章节数来自 extracted/*_章节索引.json 的实际提取结果 */
window.APP_DATA = window.APP_DATA || {};

APP_DATA.books = [
  {
    id: "general",
    name: "普通心理学",
    edition: "第6版",
    chapters: 14,
    unit: "章",
    note: "已分章，标题完整",
    accent: "#7c8f74"
  },
  {
    id: "social",
    name: "社会心理学",
    edition: "第4版",
    chapters: 0,
    blocks: 109,
    unit: "块",
    note: "原文无章标记，暂按 109 块",
    accent: "#8a8f9c"
  },
  {
    id: "child",
    name: "儿童品格的由来",
    edition: "第6版",
    chapters: 0,
    blocks: 234,
    unit: "块",
    note: "正文缺前 9 章标记，暂按 234 块",
    accent: "#b08a6a"
  },
  {
    id: "stats",
    name: "行为科学统计",
    edition: "第9版",
    chapters: 19,
    unit: "章",
    note: "已分章，公式与例题为主",
    accent: "#7f8fa0"
  }
];
