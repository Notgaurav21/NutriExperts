// Device-local profile preferences for the signed-in dashboard.
(function () {
  let currentKey = '';
  let saved = {};
  let draftPhoto = '';
  const byId = id => document.getElementById(id);

  function render() {
    const image = byId('profile-image');
    const initials = byId('profile-initials');
    image.hidden = !saved.photo;
    if (saved.photo) image.src = saved.photo;
    else image.removeAttribute('src');
    initials.hidden = !!saved.photo;
    initials.textContent = (saved.name || 'Client').trim().split(/\s+/).slice(0, 2).map(part => part[0].toUpperCase()).join('');
    byId('profile-summary').textContent = [saved.name, saved.age ? 'Age ' + saved.age : '', saved.preference].filter(Boolean).join(' · ');
    byId('profile-detail-name').textContent = saved.name || 'Not set';
    byId('profile-detail-age').textContent = saved.age || 'Not set';
    byId('profile-detail-preference').textContent = saved.preference || 'Not set';
    byId('dash-welcome').textContent = 'Welcome, ' + saved.name;
  }

  window.showClientProfile = function (user) {
    currentKey = user.id != null ? 'nutriexperts_profile_' + user.id : '';
    let stored = {};
    try { if (currentKey) stored = JSON.parse(localStorage.getItem(currentKey) || '{}') || {}; } catch (e) {}
    saved = { name: stored.name || user.name || 'Client', age: stored.age || '', preference: stored.preference || '', photo: stored.photo || '' };
    byId('profile-form').hidden = true;
    byId('profile-status').textContent = '';
    render();
  };

  document.addEventListener('DOMContentLoaded', function () {
    const form = byId('profile-form');
    if (!form) return;
    byId('profile-edit').addEventListener('click', function () {
      byId('profile-name').value = saved.name || '';
      byId('profile-age').value = saved.age || '';
      byId('profile-preference').value = saved.preference || '';
      byId('profile-photo').value = '';
      draftPhoto = saved.photo || '';
      form.hidden = false;
      byId('profile-edit').hidden = true;
      byId('profile-status').textContent = '';
      byId('profile-name').focus();
    });
    function close() {
      form.hidden = true;
      byId('profile-edit').hidden = false;
      byId('profile-edit').focus();
    }
    byId('profile-cancel').addEventListener('click', close);
    byId('profile-remove-photo').addEventListener('click', function () {
      draftPhoto = '';
      byId('profile-photo').value = '';
      byId('profile-status').textContent = 'Photo will be removed when you save.';
    });
    byId('profile-photo').addEventListener('change', async function () {
      const file = this.files[0];
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        this.value = '';
        byId('profile-status').textContent = 'Choose a JPG, PNG or WebP image under 5 MB.';
        return;
      }
      try {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        const size = Math.min(bitmap.width, bitmap.height);
        canvas.width = canvas.height = 256;
        canvas.getContext('2d').drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 256, 256);
        bitmap.close();
        draftPhoto = canvas.toDataURL('image/jpeg', .8);
        byId('profile-status').textContent = 'Photo selected. Save to apply it.';
      } catch (e) {
        this.value = '';
        byId('profile-status').textContent = 'This image could not be read. Choose another photo.';
      }
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const name = byId('profile-name').value.trim();
      if (!name) { byId('profile-status').textContent = 'Enter a display name.'; return; }
      const next = { name, age: byId('profile-age').value, preference: byId('profile-preference').value, photo: draftPhoto };
      try {
        if (!currentKey) throw new Error('No profile identifier');
        localStorage.setItem(currentKey, JSON.stringify(next));
      } catch (e) {
        byId('profile-status').textContent = 'Unable to save in this browser.';
        return;
      }
      saved = next;
      render();
      if (typeof renderAccountLinks === 'function') renderAccountLinks(currentUserCache);
      close();
      byId('profile-status').textContent = 'Profile saved on this device.';
    });
  });
})();
