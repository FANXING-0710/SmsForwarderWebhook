// HTML 转义函数：确保内容安全
function escapeHTML(str) {
    if (!str) return "";
    return str.replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
}

export async function onRequest(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const cookie = request.headers.get("Cookie") || "";
    
    // --- 环境变量读取 ---
    // 建议在 Cloudflare 后台设置 ADMIN_PASSWORD, API_TOKEN 和 AUTH_SECRET (填入你的 UUID)
    const ADMIN_PASSWORD = env.ADMIN_PASSWORD || "ADMIN_PASSWORD"; 
    const API_TOKEN = env.API_TOKEN || "API_TOKEN"; 
    const AUTH_SECRET = env.AUTH_SECRET || "84f7d53b-52ad-449c-977f-ab61f4d1a85b"; 
	// ------------------
    const GITHUB_REPO_URL = "https://github.com/FANXING-0710/SmsForwarderWebhook"; 

    const isLogged = cookie.includes(`auth_token=${AUTH_SECRET}`);
    const action = url.searchParams.get("action");

    // 1. 退出登录
    if (action === "logout") {
        return new Response("Logging out...", {
            status: 302,
            headers: {
                "Set-Cookie": `auth_token=; Path=/; HttpOnly; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`,
                "Location": "/"
            }
        });
    }

    // 2. 接收短信 (由手机 App 触发)
    const content = url.searchParams.get("content");
    if (content) {
        if (url.searchParams.get("token") !== API_TOKEN) return new Response("Unauthorized", { status: 401 });
        await env.DB.prepare("INSERT INTO messages (content) VALUES (?)").bind(content).run();
        return new Response("Success");
    }

    // 3. 登录提交 (POST)
    if (request.method === "POST") {
        const formData = await request.formData();
        if (formData.get("password") === ADMIN_PASSWORD) {
            return new Response("OK", {
                status: 302,
                headers: {
                    "Set-Cookie": `auth_token=${AUTH_SECRET}; Path=/; HttpOnly; Max-Age=86400; SameSite=Lax; Secure`,
                    "Location": "/"
                }
            });
        }
        return new Response("Redirecting...", { status: 302, headers: { "Location": "/?error=1" } });
    }

    // 4. 鉴权
    if (!isLogged) {
        if (action === "list") return new Response("Please Login", { status: 401 });
        const showError = url.searchParams.get("error") === "1";
        return new Response(getLoginHTML(showError), { headers: { "Content-Type": "text/html;charset=UTF-8" } });
    }

    // 5. 分页列表 API
    if (action === "list") {
        const page = parseInt(url.searchParams.get("page") || "1");
        const pageSize = 10;
        const offset = (page - 1) * pageSize;

        const { results } = await env.DB.prepare("SELECT timestamp, content FROM messages ORDER BY id DESC LIMIT ? OFFSET ?").bind(pageSize, offset).all();
        const total = await env.DB.prepare("SELECT COUNT(*) as count FROM messages").first("count");

        const items = results.map(row => {
            const lines = row.content.replace('\\n', '\n').split('\n');
            return {
                time: row.timestamp,
                sender: escapeHTML(lines[0] || 'Unknown'),
                messageContent: escapeHTML(lines.slice(1).join('\n'))
            };
        });

        return new Response(JSON.stringify({ items, currentPage: page, totalPages: Math.ceil(total / pageSize) }), { headers: { "Content-Type": "application/json" } });
    }

    // 6. 清空日志
    if (action === "clear") {
        await env.DB.prepare("DELETE FROM messages").run();
        return new Response("Cleared");
    }

    // 7. 返回主页
    return new Response(getMainHTML(GITHUB_REPO_URL), { headers: { "Content-Type": "text/html;charset=UTF-8" } });
}

function getLoginHTML(showError) {
    const errorMsg = showError ? `<div style="color:#ff4d4f;margin-bottom:15px;background:#fff2f0;padding:10px;border-radius:4px;border:1px solid #ffccc7;text-align:center;">❌ 密码错误</div>` : "";
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>登录</title></head>
    <body style="display:flex;justify-content:center;align-items:center;height:100vh;margin:0;background:#f0f2f5;font-family:sans-serif;">
        <form action="/" method="POST" style="background:white;padding:40px;border-radius:12px;box-shadow:0 4px 15px rgba(0,0,0,0.1);width:280px;">
            <h2 style="margin:0 0 25px;text-align:center;color:#1890ff;">短信面板</h2>${errorMsg}
            <input type="password" name="password" placeholder="管理密码" style="width:100%;padding:12px;margin-bottom:20px;box-sizing:border-box;border:1px solid #d9d9d9;border-radius:4px;" autofocus required>
            <button type="submit" style="width:100%;padding:12px;background:#1890ff;color:white;border:none;border-radius:4px;cursor:pointer;font-size:16px;">登 录</button>
        </form>
    </body></html>`;
}

function getMainHTML(githubUrl) {
    return `<!DOCTYPE html><html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>短信列表</title>
    <style>
        body{font-family:-apple-system,sans-serif;background:#f5f7f9;padding:20px;max-width:900px;margin:auto;color:#333;}
        .header{display:flex;justify-content:space-between;align-items:center;margin-bottom:30px;border-bottom:2px solid #1890ff;padding-bottom:10px;}
        .header-right{display:flex;align-items:center;gap:12px;}
        .msg{background:white;padding:20px;margin-bottom:15px;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,0.06);}
        .time{font-size:12px;color:#999;margin-bottom:8px;}
        .sender{font-weight:bold;color:#1890ff;font-size:15px;margin-bottom:8px;}
        .content{white-space:pre-wrap;line-height:1.6;background:#fafafa;padding:12px;border-radius:4px;font-size:14px;}
        .btn-group{margin-top:30px;display:flex;gap:12px;}
        button, .github-link{padding:8px 16px;cursor:pointer;border-radius:6px;border:none;font-weight:500;text-decoration:none;display:inline-flex;align-items:center;font-size:14px;}
        .btn-refresh{background:#1890ff;color:white;}
        .btn-clear{background:#ff4d4f;color:white;}
        .btn-logout{background:#8c8c8c;color:white;}
        .github-link{background:#24292e;color:white;}
        .pagination{margin:30px 0;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;}
        .page-btn{background:white;border:1px solid #d9d9d9;color:#555;min-width:35px;}
        .page-btn.active{background:#1890ff;color:white;border-color:#1890ff;}
        .page-btn:disabled{background:#f5f5f5;color:#bfbfbf;cursor:not-allowed;}
    </svg></style></head>
    <body>
        <div class="header">
            <h2 style="margin:0;">📩 短信转发</h2>
            <div class="header-right">
                <a href="${githubUrl}" target="_blank" class="github-link">
                    <svg height="18" viewBox="0 0 16 16" width="18" fill="currentColor" style="margin-right:6px;"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"></path></svg>
                    GitHub
                </a>
                <button class="btn-logout" onclick="location.href='/?action=logout'">退出</button>
            </div>
        </div>
        <div id="l">数据加载中...</div>
        <div class="pagination" id="p"></div>
        <div class="btn-group">
            <button class="btn-refresh" onclick="f(currPage)">刷新当前页</button> 
            <button class="btn-clear" onclick="c()">清空所有记录</button>
        </div>
        <script>
            let currPage = 1;
            async function f(page = 1){
                currPage = page;
                const r = await fetch('/?action=list&page=' + page);
                if(r.status === 401) { location.reload(); return; }
                const d = await r.json();
                document.getElementById('l').innerHTML = d.items.map(m=>
                    '<div class=\"msg\"><div class=\"time\">🕒 ' + m.time + '</div>' +
                    '<div class=\"sender\">来自: ' + m.sender + '</div>' +
                    '<div class=\"content\">' + m.messageContent + '</div></div>'
                ).join('') || '<div style=\"text-align:center;padding:50px;color:#999;\">暂无记录</div>';
                renderPager(d.currentPage, d.totalPages);
            }
            function renderPager(cur, total) {
                if(total <= 1) { document.getElementById('p').innerHTML = ''; return; }
                let h = '';
                h += '<button class=\"page-btn\" '+(cur<=1?'disabled':'')+' onclick=\"f('+(cur-1)+')\">上一页</button>';
                for(let i=1; i<=total; i++) {
                    if(i === 1 || i === total || (i >= cur-2 && i <= cur+2)) {
                        h += '<button class=\"page-btn '+(i===cur?'active':'')+'\" onclick=\"f('+i+')\">'+i+'</button>';
                    } else if (i === cur-3 || i === cur+3) {
                        h += '<span style=\"color:#ccc;\">...</span>';
                    }
                }
                h += '<button class=\"page-btn\" '+(cur>=total?'disabled':'')+' onclick=\"f('+(cur+1)+')\">下一页</button>';
                document.getElementById('p').innerHTML = h;
            }
            async function c(){ if(confirm('确定要永久删除所有短信记录吗？')){ await fetch('/?action=clear'); f(1); } }
            f(1);
        </script>
    </body></html>`;
}