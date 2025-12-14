const socket = io();

const joinScreen = document.getElementById('joinScreen');
const chatScreen = document.getElementById('chatScreen');

const joinForm = document.getElementById('joinForm');
const usernameInput = document.getElementById('usernameInput');
const roomInput = document.getElementById('roomInput');

const roomTitle = document.getElementById('roomTitle');
const roleBadge = document.getElementById('roleBadge');
const currentUserName = document.getElementById('currentUserName');

const userList = document.getElementById('userList');
const messagesEl = document.getElementById('messages');
const typingIndicator = document.getElementById('typingIndicator');

const messageForm = document.getElementById('messageForm');
const messageInput = document.getElementById('messageInput');

let currentUser = null;
let currentRoom = null;
let myRole = 'user';
let typingTimeout = null;

// Avatar colors for users
const avatarColors = {
    Alex: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    Sarah: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
    Mike: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
    Emma: 'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
    James: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
    default: 'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)'
};

function getAvatarColor(username) {
    return avatarColors[username] || avatarColors.default;
}

function getInitials(username) {
    return username.charAt(0).toUpperCase();
}

joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const username = usernameInput.value.trim();
    const room = roomInput.value.trim();
    if (!username || !room) return;

    currentUser = username;
    currentRoom = room;

    socket.emit('join', { username, room });

    roomTitle.innerHTML = `<i class="fas fa-comments"></i> Room: ${room}`;
    currentUserName.textContent = username;

    joinScreen.classList.add('hidden');
    chatScreen.classList.remove('hidden');
});

messageForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = messageInput.value.trim();
    if (!text) return;
    console.log('Sending chat_message:', text); // debug log
    socket.emit('chat_message', { text });
    messageInput.value = '';
    socket.emit('stop_typing');
});

messageInput.addEventListener('input', () => {
    if (!currentUser || !currentRoom) return;

    socket.emit('typing');

    if (typingTimeout) clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => {
        socket.emit('stop_typing');
    }, 1500);
});

socket.on('chat_history', (messages) => {
    console.log(`Received ${messages.length} messages in history`);
    messagesEl.innerHTML = '';
    messages.forEach(addMessage);
    messagesEl.scrollTop = messagesEl.scrollHeight;
});

socket.on('chat_message', (msg) => {
    console.log('Received new message:', msg);
    addMessage(msg);
    messagesEl.scrollTop = messagesEl.scrollHeight;
});

socket.on('system_message', (msg) => {
    addSystemMessage(msg.text, msg.timestamp);
    messagesEl.scrollTop = messagesEl.scrollHeight;
});

socket.on('presence', (users) => {
    renderUserList(users);
});

socket.on('typing', ({ username }) => {
    if (!username || username === currentUser) return;
    typingIndicator.textContent = `${username} is typing...`;
    typingIndicator.classList.remove('hidden');
});

socket.on('stop_typing', ({ username }) => {
    if (!username || username === currentUser) return;
    typingIndicator.classList.add('hidden');
});

socket.on('role', (role) => {
    myRole = role;
    roleBadge.textContent = role === 'admin' ? 'Admin' : 'User';
    roleBadge.classList.toggle('admin', role === 'admin');
});

socket.on('delete_message', ({ id }) => {
    const msgEl = document.querySelector(`.message[data-id="${id}"]`);
    if (msgEl) {
        msgEl.remove();
    }
});

function addMessage(msg) {
    const mine = msg.username === currentUser;

    const wrapper = document.createElement('div');
    wrapper.classList.add('message', mine ? 'mine' : 'theirs');
    wrapper.dataset.id = msg.id;

    // Add avatar for other users' messages
    if (!mine) {
        const avatar = document.createElement('div');
        avatar.classList.add('message-avatar');
        avatar.style.background = getAvatarColor(msg.username);
        avatar.textContent = getInitials(msg.username);
        wrapper.appendChild(avatar);
    }

    const contentWrapper = document.createElement('div');
    contentWrapper.classList.add('message-content');

    const header = document.createElement('div');
    header.classList.add('message-header');

    const nameSpan = document.createElement('span');
    nameSpan.classList.add('name');
    nameSpan.textContent = msg.username;

    const metaSpan = document.createElement('div');
    metaSpan.classList.add('meta');

    if (msg.role === 'admin') {
        const roleLabel = document.createElement('span');
        roleLabel.classList.add('role-label');
        roleLabel.textContent = 'Admin';
        metaSpan.appendChild(roleLabel);
    }

    const timeSpan = document.createElement('span');
    timeSpan.textContent = formatTime(msg.created_at);
    metaSpan.appendChild(timeSpan);

    header.appendChild(nameSpan);
    header.appendChild(metaSpan);

    const body = document.createElement('div');
    body.classList.add('message-body');
    body.textContent = msg.text;

    contentWrapper.appendChild(header);
    contentWrapper.appendChild(body);

    // Add delete button for admin (can delete any message) or user (can delete own messages)
    const canDelete = myRole === 'admin' || mine;
    if (canDelete) {
        const actions = document.createElement('div');
        actions.classList.add('message-actions');

        const deleteBtn = document.createElement('button');
        deleteBtn.classList.add('delete-btn');
        deleteBtn.innerHTML = '<i class="fas fa-trash-alt"></i>';
        deleteBtn.title = 'Delete message';
        deleteBtn.addEventListener('click', () => {
            if (confirm('Are you sure you want to delete this message?')) {
                socket.emit('delete_message', { id: msg.id });
            }
        });

        actions.appendChild(deleteBtn);
        contentWrapper.appendChild(actions);
    }

    wrapper.appendChild(contentWrapper);
    messagesEl.appendChild(wrapper);
}

function addSystemMessage(text, timestamp) {
    const wrapper = document.createElement('div');
    wrapper.classList.add('message', 'system');
    wrapper.textContent = `${formatTime(timestamp)}  •  ${text}`;
    messagesEl.appendChild(wrapper);
}

function renderUserList(users) {
    userList.innerHTML = '';

    users.forEach((u) => {
        const li = document.createElement('li');
        if (u.username === currentUser) li.classList.add('me');

        // Create avatar
        const avatar = document.createElement('div');
        avatar.classList.add('user-avatar');
        avatar.style.background = getAvatarColor(u.username);
        avatar.textContent = getInitials(u.username);

        const dot = document.createElement('span');
        dot.classList.add('status-dot');

        const nameSpan = document.createElement('span');
        nameSpan.textContent = u.username;

        li.appendChild(avatar);
        li.appendChild(dot);
        li.appendChild(nameSpan);

        // Add click handler to start DM (private chat)
        if (u.username !== currentUser) {
            li.addEventListener('click', () => {
                startDirectMessage(u.username);
            });
            li.style.cursor = 'pointer';
            li.title = `Click to chat with ${u.username}`;
        }

        userList.appendChild(li);
    });
}

function formatTime(timestamp) {
    if (!timestamp) return '';
    const d = new Date(timestamp);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
}

function startDirectMessage(targetUser) {
    // Create a unique DM room name (alphabetically sorted to ensure consistency)
    const users = [currentUser, targetUser].sort();
    const dmRoom = `dm-${users[0]}-${users[1]}`;

    // Show confirmation
    const confirmMsg = `Start a private chat with ${targetUser}?`;
    if (!confirm(confirmMsg)) return;

    // Leave current room
    socket.emit('leave_room', { room: currentRoom });

    // Update current room
    currentRoom = dmRoom;

    // Join new DM room
    socket.emit('join', { username: currentUser, room: dmRoom });

    // Update UI
    roomTitle.innerHTML = `<i class="fas fa-user-friends"></i> DM: ${targetUser}`;
    messagesEl.innerHTML = '';

    // Add a system message
    const wrapper = document.createElement('div');
    wrapper.classList.add('message', 'system');
    wrapper.textContent = `Private chat with ${targetUser}`;
    messagesEl.appendChild(wrapper);
}