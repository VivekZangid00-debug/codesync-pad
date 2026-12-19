import { useRef, useState, useEffect } from 'react';
import Editor from '@monaco-editor/react';
import axios from 'axios';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';

const LANG_EXT = {
  javascript: 'js',
  python: 'py',
  cpp: 'cpp',
  java: 'java',
  html: 'html',
  css: 'css',
};

const EXT_TO_LANG = {
  js: 'javascript',
  jsx: 'javascript',
  py: 'python',
  cpp: 'cpp',
  c: 'cpp',
  java: 'java',
  html: 'html',
  css: 'css',
};

const PISTON_LANG = {
  python: { language: 'python', version: '3.10.0' },
  cpp: { language: 'c++', version: '10.2.0' },
  java: { language: 'java', version: '15.0.2' },
};

const DEFAULT_FILES = [
  { id: 'f1', name: 'index.js', type: 'file', parentId: null },
];

export default function App() {
  const urlParams = new URLSearchParams(window.location.search);
  const [roomId, setRoomId] = useState(urlParams.get('room') || 'room-101');
  const [username, setUsername] = useState('Vivek');
  const [joined, setJoined] = useState(false);

  const [files, setFiles] = useState(DEFAULT_FILES);
  const [activeFileId, setActiveFileId] = useState('f1');
  const [language, setLanguage] = useState('javascript');
  const [users, setUsers] = useState([]);
  const [status, setStatus] = useState('');
  const [toast, setToast] = useState(null);
  const [output, setOutput] = useState('// Click "Run" to see output here...');
  const [htmlPreview, setHtmlPreview] = useState('');
  const [running, setRunning] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [expandedFolders, setExpandedFolders] = useState({});

  const editorRef = useRef(null);
  const ydocRef = useRef(null);
  const providerRef = useRef(null);
  const bindingRef = useRef(null);

  const activeFile = files.find((f) => f.id === activeFileId) || files.find((f) => f.type === 'file');
  const userColor = useRef(
    '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0')
  ).current;

  const showStatus = (msg) => {
    setStatus(msg);
    setTimeout(() => setStatus(''), 2000);
  };

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 2500);
  };

  useEffect(() => {
    if (!editorRef.current || !ydocRef.current || !providerRef.current || !activeFile) return;

    const ext = activeFile.name.split('.').pop()?.toLowerCase();
    if (EXT_TO_LANG[ext]) {
      setLanguage(EXT_TO_LANG[ext]);
    }

    if (bindingRef.current) {
      bindingRef.current.destroy();
    }

    const type = ydocRef.current.getText(`file-${activeFile.id}`);
    bindingRef.current = new MonacoBinding(
      type,
      editorRef.current.getModel(),
      new Set([editorRef.current]),
      providerRef.current.awareness
    );
  }, [activeFileId, files]);

  const handleEditorDidMount = async (editor) => {
    editorRef.current = editor;

    const doc = new Y.Doc();
    ydocRef.current = doc;

    const provider = new WebsocketProvider('ws://localhost:1234', roomId, doc);
    providerRef.current = provider;

    const awareness = provider.awareness;
    awareness.setLocalStateField('user', { name: username, color: userColor });

    awareness.on('change', () => {
      const activeUsers = Array.from(awareness.getStates().values())
        .map((s) => s.user)
        .filter(Boolean);
      setUsers(activeUsers);
    });

    const yFiles = doc.getArray('files');
    yFiles.observe(() => {
      if (yFiles.length > 0) {
        setFiles(yFiles.toArray());
      }
    });

    provider.on('sync', (isSynced) => {
      if (isSynced && yFiles.length === 0) {
        yFiles.insert(0, DEFAULT_FILES);
      } else if (isSynced && yFiles.length > 0) {
        setFiles(yFiles.toArray());
      }
    });

    const type = doc.getText(`file-${activeFileId}`);
    bindingRef.current = new MonacoBinding(type, editor.getModel(), new Set([editor]), awareness);

    try {
      const res = await axios.get(`http://localhost:5001/api/snippets/${roomId}`);
      if (res.data.code && type.toString() === '') {
        type.insert(0, res.data.code);
        setLanguage(res.data.language || 'javascript');
      }
    } catch (err) {
      console.error('Load error:', err.message);
    }
  };

  const handleCreateFile = (parentId = null) => {
    const name = window.prompt('Enter file name (e.g., app.js, style.css, main.py):');
    if (!name || !name.trim() || !ydocRef.current) return;

    const newFile = {
      id: 'f-' + Date.now(),
      name: name.trim(),
      type: 'file',
      parentId,
    };

    const yFiles = ydocRef.current.getArray('files');
    yFiles.push([newFile]);
    if (parentId) {
      setExpandedFolders((prev) => ({ ...prev, [parentId]: true }));
    }
    setActiveFileId(newFile.id);
    showStatus(`Created ${newFile.name}`);
  };

  const handleCreateFolder = (parentId = null) => {
    const name = window.prompt('Enter folder name (e.g., src, components):');
    if (!name || !name.trim() || !ydocRef.current) return;

    const newFolder = {
      id: 'd-' + Date.now(),
      name: name.trim(),
      type: 'folder',
      parentId,
    };

    const yFiles = ydocRef.current.getArray('files');
    yFiles.push([newFolder]);
    setExpandedFolders((prev) => ({ ...prev, [newFolder.id]: true }));
    showStatus(`Folder ${newFolder.name}`);
  };

  const handleDeleteItem = (e, item) => {
    e.stopPropagation();
    if (!ydocRef.current) return;
    if (item.type === 'file' && files.filter((f) => f.type === 'file').length <= 1) {
      alert('At least one file must remain in the workspace.');
      return;
    }
    if (!window.confirm(`Delete "${item.name}"?`)) return;

    const yFiles = ydocRef.current.getArray('files');
    const arr = yFiles.toArray();
    const filtered = arr.filter((f) => f.id !== item.id && f.parentId !== item.id);
    ydocRef.current.transact(() => {
      yFiles.delete(0, yFiles.length);
      yFiles.insert(0, filtered);
    });

    if (activeFileId === item.id) {
      const nextFile = filtered.find((f) => f.type === 'file');
      if (nextFile) setActiveFileId(nextFile.id);
    }
    showStatus('Deleted');
  };

  const toggleFolder = (folderId) => {
    setExpandedFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  const renderTree = (parentId = null, depth = 0) => {
    const items = files
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1));

    return items.map((item) => {
      if (item.type === 'folder') {
        const isOpen = !!expandedFolders[item.id];
        return (
          <div key={item.id}>
            <div
              onClick={() => toggleFolder(item.id)}
              style={{ ...styles.treeItem, paddingLeft: `${10 + depth * 12}px` }}
            >
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {isOpen ? '▾ ' : '▸ '}
                {item.name}
              </span>
              <span style={styles.itemActions}>
                <button
                  title="New File in Folder"
                  onClick={(e) => { e.stopPropagation(); handleCreateFile(item.id); }}
                  style={styles.miniActionBtn}
                >
                  +
                </button>
                <button
                  title="Delete Folder"
                  onClick={(e) => handleDeleteItem(e, item)}
                  style={styles.miniActionBtn}
                >
                  ×
                </button>
              </span>
            </div>
            {isOpen && renderTree(item.id, depth + 1)}
          </div>
        );
      }

      const isActive = item.id === activeFileId;
      return (
        <div
          key={item.id}
          onClick={() => setActiveFileId(item.id)}
          style={{
            ...styles.treeItem,
            paddingLeft: `${18 + depth * 12}px`,
            background: isActive ? '#37373d' : 'transparent',
            color: isActive ? '#ffffff' : '#cccccc',
          }}
        >
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <span style={{ color: '#519aba', marginRight: '6px', fontSize: '10px' }}>●</span>
            {item.name}
          </span>
          <button
            title="Delete File"
            onClick={(e) => handleDeleteItem(e, item)}
            style={styles.miniActionBtn}
          >
            ×
          </button>
        </div>
      );
    });
  };

  const handleRun = async () => {
    if (!editorRef.current) return;
    const code = editorRef.current.getValue();
    setRunning(true);

    if (language === 'html') {
      setHtmlPreview(code);
      setOutput('HTML preview updated.');
      setRunning(false);
      return;
    }

    if (language === 'javascript') {
      const logs = [];
      const originalLog = console.log;
      try {
        console.log = (...args) => {
          logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
        };
        const fn = new Function(code);
        const result = fn();
        if (result !== undefined) logs.push(String(result));
        setOutput(logs.length ? logs.join('\n') : '(No output)');
      } catch (err) {
        setOutput('Error: ' + err.message);
      } finally {
        console.log = originalLog;
        setRunning(false);
      }
      return;
    }

    try {
      const config = PISTON_LANG[language];
      const res = await axios.post('https://emkc.org/api/v2/piston/execute', {
        language: config.language,
        version: config.version,
        files: [{ content: code }],
      });
      const run = res.data.run || {};
      const out = (run.stdout || '') + (run.stderr || '');
      setOutput(out || '(No output)');
    } catch (err) {
      setOutput('Execution Error: ' + err.message);
    } finally {
      setRunning(false);
    }
  };

  const handleSave = async () => {
    if (!editorRef.current) return;
    try {
      await axios.post('http://localhost:5001/api/snippets/save', {
        room_id: roomId,
        language,
        code: editorRef.current.getValue(),
      });
      showStatus('Saved');
      showToast(`File "${activeFile?.name || roomId}" saved to MySQL!`, 'success');
    } catch {
      showStatus('Save Error');
      showToast('Save failed! Check backend server.', 'error');
    }
  };

  const handleCopyLink = () => {
    const link = `${window.location.origin}?room=${encodeURIComponent(roomId)}`;
    navigator.clipboard.writeText(link);
    showStatus('Link Copied');
    showToast('Room link copied!', 'success');
  };

  const handleDownload = () => {
    if (!editorRef.current) return;
    const code = editorRef.current.getValue();
    const ext = LANG_EXT[language] || 'txt';
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile?.name || `${roomId}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    showStatus('Downloaded');
  };

  const handleClear = () => {
    if (editorRef.current && window.confirm('Clear code in this file?')) {
      editorRef.current.setValue('');
      setOutput('// Cleared.');
      setHtmlPreview('');
      showStatus('Cleared');
    }
  };

  if (!joined) {
    return (
      <div style={styles.joinWrapper}>
        <div style={styles.joinCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span style={{ fontSize: '20px', color: '#007acc' }}>⌘</span>
            <h2 style={{ margin: 0, color: '#cccccc', fontWeight: 600, fontSize: '18px' }}>CodeSync Pad</h2>
          </div>
          <p style={{ margin: '0 0 12px', color: '#858585', fontSize: '12px' }}>
            VS Code Style Real-Time Collaborative Editor
          </p>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Your Name"
            style={styles.input}
          />
          <input
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            placeholder="Room ID"
            style={styles.input}
          />
          <button onClick={() => setJoined(true)} style={styles.primaryBtn}>
            Open Workspace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.app}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: '48px',
            right: '20px',
            background: toast.type === 'error' ? '#5a1d1d' : '#1e4620',
            border: `1px solid ${toast.type === 'error' ? '#f48771' : '#4ec9b0'}`,
            color: '#ffffff',
            padding: '10px 16px',
            borderRadius: '4px',
            fontSize: '13px',
            boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span>{toast.type === 'error' ? '❌' : '✅'}</span>
          <span>{toast.message}</span>
        </div>
      )}

      <div style={styles.titleBar}>
        <div style={styles.titleLeft}>
          <span style={{ color: '#007acc', fontWeight: 700, marginRight: '8px' }}>⌘</span>
          <span style={{ color: '#cccccc', fontSize: '12px' }}>
            {activeFile?.name} — CodeSync Pad ({roomId})
          </span>
        </div>

        <div style={styles.titleActions}>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            style={styles.select}
          >
            <option value="javascript">JavaScript</option>
            <option value="python">Python</option>
            <option value="cpp">C++</option>
            <option value="java">Java</option>
            <option value="html">HTML</option>
            <option value="css">CSS</option>
          </select>

          <button onClick={handleRun} disabled={running} style={styles.btnRun}>
            {running ? 'Running...' : '▶ Run'}
          </button>
          <button onClick={handleSave} style={styles.iconBtn}>Save</button>
          <button onClick={handleCopyLink} style={styles.iconBtn}>Copy Link</button>
          <button onClick={handleDownload} style={styles.iconBtn}>Download</button>
          <button onClick={handleClear} style={styles.btnDanger}>Clear</button>
        </div>
      </div>

      <div style={styles.workbench}>
        <div style={styles.activityBar}>
          <button
            onClick={() => setShowSidebar(!showSidebar)}
            title="Toggle Explorer"
            style={{
              ...styles.activityBtn,
              borderLeft: showSidebar ? '2px solid #ffffff' : '2px solid transparent',
              color: showSidebar ? '#ffffff' : '#858585',
            }}
          >
            📁
          </button>
          <button onClick={handleRun} title="Run Code" style={styles.activityBtn}>▶</button>
          <button onClick={handleCopyLink} title="Copy Room Link" style={styles.activityBtn}>🔗</button>
        </div>

        {showSidebar && (
          <div style={styles.sidebar}>
            <div style={styles.sidebarHeader}>
              <span>EXPLORER</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  onClick={() => handleCreateFile(null)}
                  title="New File"
                  style={styles.explorerActionBtn}
                >
                  +📄
                </button>
                <button
                  onClick={() => handleCreateFolder(null)}
                  title="New Folder"
                  style={styles.explorerActionBtn}
                >
                  +📁
                </button>
              </div>
            </div>

            <div style={styles.sidebarSection}>
              <div style={styles.folderHeader}>▾ {roomId.toUpperCase()}</div>
              {renderTree(null)}
            </div>

            <div style={{ ...styles.sidebarHeader, marginTop: '16px' }}>
              <span>ONLINE ({users.length})</span>
            </div>
            <div style={styles.sidebarSection}>
              {users.map((u, i) => (
                <div key={i} style={styles.userRow}>
                  <span style={{ ...styles.dot, background: u.color || '#007acc' }} />
                  <span>{u.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={styles.editorAndOutput}>
          <div style={styles.editorCol}>
            <div style={styles.tabBar}>
              {files
                .filter((f) => f.type === 'file')
                .map((file) => {
                  const isActive = file.id === activeFileId;
                  return (
                    <div
                      key={file.id}
                      onClick={() => setActiveFileId(file.id)}
                      style={isActive ? styles.activeTab : styles.inactiveTab}
                    >
                      <span style={{ color: '#519aba', marginRight: '6px', fontSize: '10px' }}>●</span>
                      {file.name}
                    </div>
                  );
                })}
            </div>

            <div style={styles.breadcrumb}>
              {roomId} › {activeFile?.name}
            </div>

            <div style={{ flex: 1, minHeight: 0 }}>
              <Editor
                height="100%"
                width="100%"
                language={language}
                theme="vs-dark"
                options={{
                  fontSize: 14,
                  fontFamily: "'Cascadia Code', 'Fira Code', Menlo, Monaco, monospace",
                  minimap: { enabled: true },
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                }}
                onMount={handleEditorDidMount}
              />
            </div>
          </div>

          <div style={styles.outputPanel}>
            <div style={styles.outputHeader}>
              <div style={styles.outputTab}>
                {language === 'html' ? 'LIVE PREVIEW' : 'OUTPUT'}
              </div>
              <button
                onClick={() => { setOutput(''); setHtmlPreview(''); }}
                style={styles.clearOutBtn}
              >
                Clear
              </button>
            </div>
            {language === 'html' ? (
              <iframe
                title="HTML Preview"
                srcDoc={htmlPreview}
                style={{ flex: 1, width: '100%', border: 'none', background: '#ffffff' }}
              />
            ) : (
              <pre style={styles.outputBody}>{output}</pre>
            )}
          </div>
        </div>
      </div>

      <div style={styles.statusBar}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span>⑂ room: {roomId}</span>
          <span>
            👥 {users.length} Joined: {users.map((u) => u.name).join(', ') || 'Connecting...'}
          </span>
          {status && (
            <span style={{ background: 'rgba(255,255,255,0.2)', padding: '1px 6px', borderRadius: '2px' }}>
              {status}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span>UTF-8</span>
          <span>{language.toUpperCase()}</span>
        </div>
      </div>
    </div>
  );
}

const styles = {
  app: {
    width: '100vw',
    height: '100vh',
    display: 'flex',
    flexDirection: 'column',
    background: '#1e1e1e',
    color: '#cccccc',
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    overflow: 'hidden',
  },
  joinWrapper: {
    height: '100vh',
    width: '100vw',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#1e1e1e',
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  joinCard: {
    width: '340px',
    padding: '28px',
    background: '#252526',
    border: '1px solid #3c3c3c',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
    boxShadow: '0 12px 32px rgba(0,0,0,0.5)',
  },
  input: {
    padding: '8px 10px',
    background: '#3c3c3c',
    border: '1px solid #3c3c3c',
    color: '#cccccc',
    fontSize: '13px',
    outline: 'none',
  },
  primaryBtn: {
    padding: '9px',
    border: 'none',
    background: '#007acc',
    color: '#ffffff',
    fontWeight: 500,
    fontSize: '13px',
    cursor: 'pointer',
    marginTop: '6px',
  },
  titleBar: {
    height: '38px',
    background: '#323233',
    borderBottom: '1px solid #252526',
    padding: '0 12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
  },
  titleLeft: {
    display: 'flex',
    alignItems: 'center',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
  },
  titleActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  select: {
    padding: '3px 6px',
    background: '#3c3c3c',
    border: '1px solid #3c3c3c',
    color: '#cccccc',
    fontSize: '12px',
    outline: 'none',
  },
  btnRun: {
    padding: '3px 10px',
    background: '#0e639c',
    border: 'none',
    color: '#ffffff',
    fontSize: '12px',
    cursor: 'pointer',
  },
  iconBtn: {
    padding: '3px 8px',
    background: '#3c3c3c',
    border: '1px solid #454545',
    color: '#cccccc',
    fontSize: '12px',
    cursor: 'pointer',
  },
  btnDanger: {
    padding: '3px 8px',
    background: '#5a1d1d',
    border: '1px solid #752525',
    color: '#f48771',
    fontSize: '12px',
    cursor: 'pointer',
  },
  workbench: {
    flex: 1,
    display: 'flex',
    minHeight: 0,
    overflow: 'hidden',
  },
  activityBar: {
    width: '44px',
    background: '#333333',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    paddingTop: '8px',
    gap: '8px',
    flexShrink: 0,
  },
  activityBtn: {
    width: '100%',
    height: '38px',
    background: 'transparent',
    border: 'none',
    color: '#858585',
    fontSize: '16px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidebar: {
    width: '210px',
    background: '#252526',
    borderRight: '1px solid #1e1e1e',
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    userSelect: 'none',
    overflowY: 'auto',
  },
  sidebarHeader: {
    padding: '10px 10px 6px',
    fontSize: '11px',
    color: '#bbbbbb',
    letterSpacing: '0.5px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  explorerActionBtn: {
    background: '#3c3c3c',
    border: 'none',
    color: '#cccccc',
    fontSize: '11px',
    padding: '2px 5px',
    cursor: 'pointer',
    borderRadius: '2px',
  },
  sidebarSection: {
    display: 'flex',
    flexDirection: 'column',
  },
  folderHeader: {
    padding: '4px 10px',
    fontSize: '11px',
    fontWeight: 700,
    color: '#cccccc',
  },
  treeItem: {
    padding: '4px 10px',
    fontSize: '13px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    cursor: 'pointer',
  },
  itemActions: {
    display: 'flex',
    gap: '2px',
  },
  miniActionBtn: {
    background: 'transparent',
    border: 'none',
    color: '#858585',
    fontSize: '13px',
    cursor: 'pointer',
    padding: '0 3px',
    lineHeight: 1,
  },
  userRow: {
    padding: '4px 14px',
    fontSize: '12px',
    color: '#cccccc',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  dot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    flexShrink: 0,
  },
  editorAndOutput: {
    flex: 1,
    display: 'flex',
    minWidth: 0,
    overflow: 'hidden',
  },
  editorCol: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    background: '#1e1e1e',
  },
  tabBar: {
    height: '34px',
    background: '#252526',
    display: 'flex',
    alignItems: 'center',
    overflowX: 'auto',
    flexShrink: 0,
  },
  activeTab: {
    height: '100%',
    padding: '0 14px',
    background: '#1e1e1e',
    borderTop: '1px solid #007acc',
    borderRight: '1px solid #252526',
    color: '#ffffff',
    fontSize: '12px',
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  inactiveTab: {
    height: '100%',
    padding: '0 14px',
    background: '#2d2d2d',
    borderRight: '1px solid #252526',
    color: '#969696',
    fontSize: '12px',
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  breadcrumb: {
    height: '22px',
    padding: '0 14px',
    background: '#1e1e1e',
    color: '#858585',
    fontSize: '11px',
    display: 'flex',
    alignItems: 'center',
    borderBottom: '1px solid #2d2d2d',
    flexShrink: 0,
  },
  outputPanel: {
    width: '34%',
    minWidth: '240px',
    background: '#1e1e1e',
    borderLeft: '1px solid #333333',
    display: 'flex',
    flexDirection: 'column',
  },
  outputHeader: {
    height: '34px',
    background: '#252526',
    padding: '0 10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottom: '1px solid #1e1e1e',
    flexShrink: 0,
  },
  outputTab: {
    fontSize: '11px',
    color: '#e7e7e7',
    borderBottom: '1px solid #007acc',
    padding: '9px 2px',
    letterSpacing: '0.4px',
  },
  clearOutBtn: {
    background: 'transparent',
    border: '1px solid #454545',
    color: '#cccccc',
    fontSize: '11px',
    padding: '2px 7px',
    cursor: 'pointer',
  },
  outputBody: {
    margin: 0,
    padding: '12px',
    color: '#d4d4d4',
    fontSize: '13px',
    fontFamily: "'Cascadia Code', Menlo, Monaco, monospace",
    overflow: 'auto',
    whiteSpace: 'pre-wrap',
    flex: 1,
  },
  statusBar: {
    height: '22px',
    background: '#007acc',
    color: '#ffffff',
    padding: '0 12px',
    fontSize: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
  },
};
