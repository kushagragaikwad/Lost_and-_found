import { api, clearCachedMe, setMemoryToken } from '../api.js';
import { clearEl, h, toast } from '../ui.js';

export function renderProfile(root, user, onUserUpdated) {
  clearEl(root);
  root.className = 'app-content view-enter';

  const nameIn = h('input', { class: 'input', value: user.name || '' });
  const deptIn = h('input', { class: 'input', value: user.department || '', placeholder: 'e.g. B.Tech CSE (5J)' });
  const phoneIn = h('input', { class: 'input', value: user.phone || '', placeholder: '+91 ...' });
  const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save profile');

  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      const data = await api.patch('/api/auth/profile', {
        name: nameIn.value.trim(),
        department: deptIn.value.trim(),
        phone: phoneIn.value.trim(),
      });
      clearCachedMe();
      if (onUserUpdated) onUserUpdated(data.user);
      toast('Profile updated.');
    } catch (err) {
      toast(err.message || 'Unable to update profile.', true);
    } finally {
      saveBtn.disabled = false;
    }
  });

  const curPwd = h('input', { type: 'password', class: 'input', placeholder: 'Current password' });
  const newPwd = h('input', { type: 'password', class: 'input', placeholder: 'New password (min 8 chars, letter & number)' });
  const pwdErr = h('div', { class: 'field-error', hidden: true });
  const pwdBtn = h('button', { type: 'button', class: 'btn btn-outline' }, 'Update password');

  pwdBtn.addEventListener('click', async () => {
    pwdErr.hidden = true;
    pwdBtn.disabled = true;
    try {
      await api.post('/api/auth/change-password', {
        current_password: curPwd.value,
        new_password: newPwd.value,
      });
      curPwd.value = '';
      newPwd.value = '';
      toast('Password updated.');
    } catch (err) {
      pwdErr.textContent = err.message || 'Could not update password.';
      pwdErr.hidden = false;
    } finally {
      pwdBtn.disabled = false;
    }
  });

  const signOutBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-rose',
      onClick: async () => {
        await api.post('/api/auth/logout', {});
        setMemoryToken(null);
        clearCachedMe();
        window.location.href = '/login';
      },
    },
    'Sign out',
  );

  root.append(
    h('div', { class: 'page-head' }, [
      h('div', {}, [
        h('h1', { class: 'page-title' }, 'Profile & Account'),
        h('p', { class: 'page-sub' }, `${user.email} · Role: ${user.role}`),
      ]),
      signOutBtn,
    ]),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '20px' } }, [
      h('div', { class: 'card', style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
        h('h2', { style: { margin: 0, fontSize: '17px' } }, 'Personal information'),
        h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Full name'),
        nameIn,
        h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Department'),
        deptIn,
        h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Phone'),
        phoneIn,
        saveBtn,
      ]),
      h('div', { class: 'card', style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
        h('h2', { style: { margin: 0, fontSize: '17px' } }, 'Security & password'),
        h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Current password'),
        curPwd,
        h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'New password'),
        newPwd,
        pwdErr,
        pwdBtn,
        h('div', { style: { marginTop: '8px', fontSize: '13px', color: 'var(--sub)' } }, [
          h('a', { href: '#/mine', style: { textDecoration: 'underline' } }, 'Manage my reports'),
        ]),
      ]),
    ]),
  );
}
