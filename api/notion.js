export default async function handler(req, res) {
  // 允許 CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const NOTION_TOKEN = process.env.NOTION_TOKEN;

  if (!NOTION_TOKEN) {
    return res.status(500).json({ error: 'NOTION_TOKEN not configured' });
  }

  const { action, databaseId, pageId } = req.query;
  const notionUrl = 'https://api.notion.com/v1';
  const headers = {
    'Authorization': `Bearer ${NOTION_TOKEN}`,
    'Notion-Version': '2022-06-28',
    'Content-Type': 'application/json'
  };

  try {
    // 取得資料庫 schema
    if (action === 'getDatabase') {
      const response = await fetch(`${notionUrl}/databases/${databaseId}`, {
        method: 'GET',
        headers
      });
      const data = await response.json();
      return res.status(response.status).json(data);
    }

    // 查詢資料庫（逐頁讀完，Notion 每次最多回傳 100 筆）
    if (action === 'query') {
      const allResults = [];
      let startCursor;
      let pages = 0;
      const MAX_PAGES = 100; // 安全上限：最多 10,000 筆

      do {
        const body = {
          sorts: [{ property: 'title', direction: 'descending' }],
          page_size: 100
        };
        if (startCursor) body.start_cursor = startCursor;

        const response = await fetch(`${notionUrl}/databases/${databaseId}/query`, {
          method: 'POST',
          headers,
          body: JSON.stringify(body)
        });
        const data = await response.json();

        // 任何一頁失敗就整體回報錯誤，避免只拿到部分資料
        if (!response.ok) {
          return res.status(response.status).json(data);
        }

        allResults.push(...(data.results || []));
        startCursor = data.has_more ? data.next_cursor : undefined;
        pages++;
      } while (startCursor && pages < MAX_PAGES);

      return res.status(200).json({ object: 'list', results: allResults, has_more: false });
    }

    // 更新頁面
    if (action === 'update' && pageId) {
      const response = await fetch(`${notionUrl}/pages/${pageId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(req.body)
      });
      const data = await response.json();
      return res.status(response.status).json(data);
    }

    // 刪除頁面 (歸檔)
    if (action === 'delete' && pageId) {
      const response = await fetch(`${notionUrl}/pages/${pageId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ archived: true })
      });
      const data = await response.json();
      return res.status(response.status).json(data);
    }

    // 建立頁面
    if (req.method === 'POST') {
      const response = await fetch(`${notionUrl}/pages`, {
        method: 'POST',
        headers,
        body: JSON.stringify(req.body)
      });
      const data = await response.json();
      return res.status(response.status).json(data);
    }

    return res.status(400).json({ error: 'Invalid action' });
  } catch (error) {
    console.error('Notion API error:', error);
    return res.status(500).json({ error: error.message });
  }
}
