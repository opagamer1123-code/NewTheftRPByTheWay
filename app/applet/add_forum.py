with open('index.html', 'r', encoding='utf-8') as f:
    content = f.read()

import re

# Update nav links to use switchPage('home') and switchPage('forum')
content = content.replace(
    '<a href="#join">How To Start Playing?</a>',
    '<a href="javascript:void(0);" onclick="switchPage(\'home\'); document.getElementById(\'join\').scrollIntoView({behavior:\'smooth\'});">How To Start Playing?</a>'
)
content = content.replace(
    '<a href="#forum" style="color:#ffffff;">FORUM</a>',
    '<a href="javascript:void(0);" onclick="switchPage(\'forum\');" style="color:#ffffff;">FORUM</a>'
)

# Also update Logo link to go home
content = content.replace(
    '<a href="#home"><img src="/assets/aistudio/theft_role_play_logo_transparent__1__55ad2066.png"',
    '<a href="javascript:void(0);" onclick="switchPage(\'home\'); window.scrollTo({top:0,behavior:\'smooth\'});"><img src="/assets/aistudio/theft_role_play_logo_transparent__1__55ad2066.png"'
)

forum_page_html = """
<div id="forum-page" style="display:none; max-width:1100px; margin:0 auto; padding:40px 16px; box-sizing:border-box;">
  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:24px; border-bottom:1px solid #484f58; padding-bottom:16px;">
    <div>
      <h1 style="font-family:var(--head); font-size:2rem; color:#fff; margin:0 0 6px 0;">Theft RP Community Forum</h1>
      <p style="color:#fff; margin:0;">Discuss roleplay, apply for factions, and connect with the community.</p>
    </div>
    <div style="display:flex; gap:10px;">
      <button class="btn" onclick="openNewThreadModal()" style="background:var(--accent); color:var(--onaccent); font-weight:600; cursor:pointer;">+ New Thread</button>
      <button class="btn ghost" onclick="switchPage('home')" style="color:#fff; border:1px solid #484f58; cursor:pointer;">Back to Home</button>
    </div>
  </div>

  <div style="display:grid; grid-template-columns: 240px 1fr; gap:24px;" id="forum-main-layout">
    <!-- Categories Sidebar -->
    <div style="background:#21262d; border:1px solid #484f58; border-radius:10px; padding:16px; height:fit-content;">
      <h3 style="color:#fff; font-size:1.1rem; margin-top:0; margin-bottom:12px; border-bottom:1px solid #484f58; padding-bottom:8px;">Categories</h3>
      <div style="display:grid; gap:8px;">
        <button onclick="filterCategory('All')" class="forum-cat-btn" style="background:#30363D; color:#fff; border:1px solid #484f58; border-radius:6px; padding:8px 12px; text-align:left; cursor:pointer; font-weight:600;">All Discussions</button>
        <button onclick="filterCategory('Announcements')" class="forum-cat-btn" style="background:transparent; color:#fff; border:1px solid transparent; border-radius:6px; padding:8px 12px; text-align:left; cursor:pointer;">Server Announcements</button>
        <button onclick="filterCategory('General')" class="forum-cat-btn" style="background:transparent; color:#fff; border:1px solid transparent; border-radius:6px; padding:8px 12px; text-align:left; cursor:pointer;">General Roleplay</button>
        <button onclick="filterCategory('Factions')" class="forum-cat-btn" style="background:transparent; color:#fff; border:1px solid transparent; border-radius:6px; padding:8px 12px; text-align:left; cursor:pointer;">Faction Applications</button>
        <button onclick="filterCategory('Support')" class="forum-cat-btn" style="background:transparent; color:#fff; border:1px solid transparent; border-radius:6px; padding:8px 12px; text-align:left; cursor:pointer;">Support & Bugs</button>
      </div>
    </div>

    <!-- Threads Area -->
    <div id="forum-content-area">
      <div id="threads-list" style="display:grid; gap:12px;">
        <!-- Rendered dynamically -->
      </div>
    </div>
  </div>

  <!-- Thread Detail View (Hidden by default) -->
  <div id="thread-detail-view" style="display:none;">
    <button onclick="backToThreads()" style="background:none; border:none; color:var(--accent); cursor:pointer; font-weight:600; font-size:1rem; margin-bottom:16px; padding:0;">&larr; Back to all discussions</button>
    <div id="thread-detail-content" style="background:#21262d; border:1px solid #484f58; border-radius:10px; padding:24px; margin-bottom:20px;"></div>
    <h3 style="color:#fff; margin-bottom:12px;">Replies</h3>
    <div id="replies-list" style="display:grid; gap:12px; margin-bottom:20px;"></div>
    <div style="background:#21262d; border:1px solid #484f58; border-radius:10px; padding:20px;">
      <h4 style="color:#fff; margin-top:0;">Post a Reply</h4>
      <textarea id="reply-text" placeholder="Write your reply..." style="width:100%; height:90px; background:#101014; color:#fff; border:1px solid #484f58; border-radius:6px; padding:10px; box-sizing:border-box; margin-bottom:10px; font-family:inherit;"></textarea>
      <button class="btn" onclick="submitReply()" style="background:var(--accent); color:var(--onaccent); cursor:pointer;">Send Reply</button>
    </div>
  </div>

  <!-- New Thread Modal -->
  <div id="new-thread-modal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.7); align-items:center; justify-content:center; z-index:1000;">
    <div style="background:#21262d; border:1px solid #484f58; border-radius:12px; padding:28px; width:100%; max-width:540px; box-sizing:border-box;">
      <h2 style="color:#fff; margin-top:0;">Create New Thread</h2>
      <label style="display:grid; gap:6px; margin-bottom:14px; color:#fff; font-weight:600;">
        Category
        <select id="new-thread-cat" style="background:#101014; color:#fff; border:1px solid #484f58; border-radius:6px; padding:10px;">
          <option value="General">General Roleplay</option>
          <option value="Announcements">Server Announcements</option>
          <option value="Factions">Faction Applications</option>
          <option value="Support">Support & Bugs</option>
        </select>
      </label>
      <label style="display:grid; gap:6px; margin-bottom:14px; color:#fff; font-weight:600;">
        Title
        <input type="text" id="new-thread-title" placeholder="Thread title..." style="background:#101014; color:#fff; border:1px solid #484f58; border-radius:6px; padding:10px;">
      </label>
      <label style="display:grid; gap:6px; margin-bottom:20px; color:#fff; font-weight:600;">
        Message
        <textarea id="new-thread-body" placeholder="What's on your mind?" style="background:#101014; color:#fff; border:1px solid #484f58; border-radius:6px; padding:10px; height:120px; font-family:inherit;"></textarea>
      </label>
      <div style="display:flex; justify-content:flex-end; gap:10px;">
        <button class="btn ghost" onclick="closeNewThreadModal()" style="color:#fff; border:1px solid #484f58; cursor:pointer;">Cancel</button>
        <button class="btn" onclick="createNewThread()" style="background:var(--accent); color:var(--onaccent); cursor:pointer;">Publish Thread</button>
      </div>
    </div>
  </div>
</div>

<script>
  let currentCategory = 'All';
  let activeThreadId = null;

  let forumThreads = JSON.parse(localStorage.getItem('theft_rp_forum_threads') || JSON.stringify([
    {
      id: 1,
      category: 'Announcements',
      title: 'Welcome to Theft RP - Community Rules & Guidelines',
      author: 'Admin Team',
      date: '2026-12-10',
      content: 'Welcome to Theft RP! Please ensure you read all city rules before stepping into Los Santos. We maintain a high standard of roleplay.',
      replies: [
        { author: 'OfficerMiller', date: '2026-12-10', content: 'Glad to be here! Ready for patrol.' }
      ]
    },
    {
      id: 2,
      category: 'Factions',
      title: 'Police Department (LSPD) Applications Open',
      author: 'Chief Vance',
      date: '2026-12-10',
      content: 'Applications for LSPD officers and detectives are now officially open. Submit your application form with your past experience.',
      replies: []
    },
    {
      id: 3,
      category: 'General',
      title: 'Looking for business partners for Downtown Bar',
      author: 'JohnnyCash',
      date: '2026-12-11',
      content: 'Hey everyone, I am opening up a nightclub in Vinewood and looking for reliable managers and bartenders.',
      replies: []
    }
  ]));

  function saveThreads() {
    localStorage.setItem('theft_rp_forum_threads', JSON.stringify(forumThreads));
  }

  function switchPage(page) {
    let mainWrap = document.getElementById('main-content-wrap');
    const forumPage = document.getElementById('forum-page');
    if (!mainWrap) {
      mainWrap = document.createElement('div');
      mainWrap.id = 'main-content-wrap';
      while (document.body.firstChild && document.body.firstChild !== forumPage) {
        mainWrap.appendChild(document.body.firstChild);
      }
      document.body.insertBefore(mainWrap, forumPage);
    }

    if (page === 'forum') {
      mainWrap.style.display = 'none';
      forumPage.style.display = 'block';
      renderThreads();
    } else {
      mainWrap.style.display = 'block';
      forumPage.style.display = 'none';
    }
    window.scrollTo({top:0, behavior:'smooth'});
  }

  function filterCategory(cat) {
    currentCategory = cat;
    document.querySelectorAll('.forum-cat-btn').forEach(btn => {
      if (btn.textContent.includes(cat) || (cat === 'All' && btn.textContent.includes('All'))) {
        btn.style.background = '#30363D';
        btn.style.borderColor = '#484f58';
        btn.style.fontWeight = '600';
      } else {
        btn.style.background = 'transparent';
        btn.style.borderColor = 'transparent';
        btn.style.fontWeight = '400';
      }
    });
    renderThreads();
  }

  function renderThreads() {
    const list = document.getElementById('threads-list');
    const detailView = document.getElementById('thread-detail-view');
    const mainLayout = document.getElementById('forum-main-layout');
    detailView.style.display = 'none';
    mainLayout.style.display = 'grid';

    const filtered = currentCategory === 'All' ? forumThreads : forumThreads.filter(t => t.category === currentCategory);
    
    if (filtered.length === 0) {
      list.innerHTML = '<div style="background:#21262d; border:1px solid #484f58; border-radius:10px; padding:24px; text-align:center; color:#fff;">No discussions found in this category yet. Be the first to start one!</div>';
      return;
    }

    list.innerHTML = filtered.map(t => `
      <div onclick="openThread(\\'${t.id}\\')" style="background:#21262d; border:1px solid #484f58; border-radius:10px; padding:18px; cursor:pointer; transition:border-color 0.2s;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px;">
          <h4 style="color:#fff; margin:0; font-size:1.1rem;">${t.title}</h4>
          <span style="background:#30363D; color:var(--accent); font-size:0.75rem; padding:3px 8px; border-radius:99px; border:1px solid #484f58;">${t.category}</span>
        </div>
        <p style="color:#fff; margin:0 0 10px 0; font-size:0.9rem; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${t.content}</p>
        <div style="display:flex; justify-content:space-between; font-size:0.8rem; color:#fff;">
          <span>Started by <b>${t.author}</b> on ${t.date}</span>
          <span>${t.replies.length} replies</span>
        </div>
      </div>
    `).join('');
  }

  function openThread(id) {
    activeThreadId = Number(id);
    const thread = forumThreads.find(t => t.id === activeThreadId);
    if (!thread) return;

    document.getElementById('forum-main-layout').style.display = 'none';
    document.getElementById('thread-detail-view').style.display = 'block';

    document.getElementById('thread-detail-content').innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px;">
        <h2 style="color:#fff; margin:0;">${thread.title}</h2>
        <span style="background:#30363D; color:var(--accent); font-size:0.8rem; padding:4px 10px; border-radius:99px; border:1px solid #484f58;">${thread.category}</span>
      </div>
      <div style="font-size:0.85rem; color:#fff; margin-bottom:16px;">Posted by <b>${thread.author}</b> on ${thread.date}</div>
      <p style="color:#fff; line-height:1.6; margin:0;">${thread.content}</p>
    `;

    const repliesList = document.getElementById('replies-list');
    if (thread.replies.length === 0) {
      repliesList.innerHTML = '<div style="color:#fff; font-style:italic;">No replies yet. Be the first to reply!</div>';
    } else {
      repliesList.innerHTML = thread.replies.map(r => `
        <div style="background:#21262d; border:1px solid #484f58; border-radius:8px; padding:16px;">
          <div style="font-size:0.85rem; color:#fff; margin-bottom:8px;"><b>${r.author}</b> replied on ${r.date}</div>
          <p style="color:#fff; margin:0; line-height:1.5;">${r.content}</p>
        </div>
      `).join('');
    }
  }

  function backToThreads() {
    activeThreadId = null;
    renderThreads();
  }

  function openNewThreadModal() {
    document.getElementById('new-thread-modal').style.display = 'flex';
  }

  function closeNewThreadModal() {
    document.getElementById('new-thread-modal').style.display = 'none';
  }

  function createNewThread() {
    const cat = document.getElementById('new-thread-cat').value;
    const title = document.getElementById('new-thread-title').value.trim();
    const body = document.getElementById('new-thread-body').value.trim();

    if (!title || !body) {
      alert('Please fill in both title and message.');
      return;
    }

    const newT = {
      id: Date.now(),
      category: cat,
      title: title,
      author: 'Citizen_' + Math.floor(Math.random() * 900 + 100),
      date: new Date().toISOString().split('T')[0],
      content: body,
      replies: []
    };

    forumThreads.unshift(newT);
    saveThreads();
    closeNewThreadModal();

    document.getElementById('new-thread-title').value = '';
    document.getElementById('new-thread-body').value = '';

    renderThreads();
  }

  function submitReply() {
    const text = document.getElementById('reply-text').value.trim();
    if (!text) {
      alert('Please write a reply.');
      return;
    }

    const thread = forumThreads.find(t => t.id === activeThreadId);
    if (!thread) return;

    thread.replies.push({
      author: 'Citizen_' + Math.floor(Math.random() * 900 + 100),
      date: new Date().toISOString().split('T')[0],
      content: text
    });

    saveThreads();
    document.getElementById('reply-text').value = '';
    openThread(activeThreadId);
  }
</script>
"""

content = content.replace('</body>', forum_page_html + '\n</body>')

with open('index.html', 'w', encoding='utf-8') as f:
    f.write(content)

print('Forum page added successfully')
