import { useEffect, useState } from 'react';

const LABELS = {
  task_assigned: 'Yeni görev',
  due_date_reminder: 'Yaklaşan son teslim',
  task_completed: 'Görev tamamlandı'
};

function formatDate(value) {
  if (!value) return '';
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day}.${month}.${year}`;
}

export default function NotificationsPanel({ token }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadNotifications() {
      setLoading(true);
      setError('');
      try {
        const response = await fetch('/api/notifications', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal
        });
        if (!response.ok) throw new Error('Bildirimler alınamadı.');
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error('Bildirimler alınamadı.');
        if (!controller.signal.aborted) setNotifications(data);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message || 'Bildirimler alınamadı.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadNotifications();
    return () => controller.abort();
  }, [token, refreshKey]);

  return (
    <section
      id="task-notifications"
      aria-label="Bildirimler"
      style={{
        maxWidth: '960px',
        margin: '20px auto 0',
        padding: '20px',
        backgroundColor: '#fff',
        border: '1px solid #e7e5e4',
        borderRadius: '12px',
        color: '#344941',
        boxSizing: 'border-box'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '1.2rem', color: '#134e4a' }}>Bildirimler</h2>
        <button
          type="button"
          disabled={loading}
          onClick={() => setRefreshKey(value => value + 1)}
          style={{ padding: '8px 12px', color: '#115e59', backgroundColor: '#fff', border: '1px solid #115e59', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}
        >
          Bildirimleri yenile
        </button>
      </div>

      {loading && <p role="status">Bildirimler yükleniyor...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!loading && !error && notifications.length === 0 && (
        <p style={{ color: '#57534e' }}>Henüz bildirim yok.</p>
      )}

      {!loading && !error && notifications.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, marginBottom: 0, maxHeight: '360px', overflowY: 'auto' }}>
          {notifications.map(notification => (
            <li
              key={`${notification.type}-${notification.taskId}`}
              style={{ padding: '14px 12px', marginBottom: 8, borderRadius: 8, backgroundColor: notification.type === 'due_date_reminder' ? '#fff7e6' : '#f0f8f4', overflowWrap: 'anywhere' }}
            >
              <strong style={{ color: notification.type === 'due_date_reminder' ? '#92400e' : '#115e59' }}>
                {LABELS[notification.type]}
              </strong>
              <p style={{ margin: '6px 0' }}>
                {notification.childName && `${notification.childName}: `}
                {notification.taskTitle}
              </p>
              <span style={{ color: '#57534e', fontSize: '0.85rem' }}>
                {notification.type === 'task_completed'
                  ? `Tamamlanma: ${formatDate(notification.occurredAt)}`
                  : notification.type === 'task_assigned'
                    ? `Atanma: ${formatDate(notification.occurredAt)} · Son teslim: ${formatDate(notification.dueDate)}`
                    : `Son teslim: ${formatDate(notification.dueDate)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
