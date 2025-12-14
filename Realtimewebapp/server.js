const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const {
    initDb,
    saveMessage,
    getRecentMessages,
    upsertUserPresence,
    removeUserPresence,
    getRoomUsers,
    setUserRole,
    getUserRole,
    deleteMessage,
    getMessageById
} = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

initDb();

app.use(express.static(path.join(__dirname, 'public')));

const onlineUsers = new Map(); // socket.id -> { username, room }

// Bot response system
const botUsers = ['Alex', 'Sarah', 'Mike', 'Emma', 'James'];

// Contextual response patterns
const responsePatterns = {
    greetings: {
        keywords: ['hello', 'hi', 'hey', 'good morning', 'good evening', 'sup', 'greetings'],
        responses: {
            Alex: ['Hello! Good to see you here! 👋', 'Hey! How can I help you today?', 'Hi there! Welcome!'],
            Sarah: ['Hey! So glad you\'re here! 😊', 'Hi! How are you doing?', 'Hello! Great to see you!'],
            Mike: ['Hey! What\'s up? 🚀', 'Yo! Good to see you!', 'Hey there! How\'s it going?'],
            Emma: ['Hello! Happy to chat with you! ✨', 'Hi! Hope you\'re doing well!', 'Hey! Welcome to the team!'],
            James: ['Hi! Ready to collaborate! 🎯', 'Hello! Let\'s get started!', 'Hey! Good timing!']
        }
    },
    questions: {
        keywords: ['?', 'how', 'what', 'when', 'where', 'why', 'who', 'can you', 'could you', 'would you'],
        responses: {
            Alex: ['Good question! Let me think about that...', 'I\'d say yes, that\'s definitely possible!', 'From my experience, I think...'],
            Sarah: ['That\'s an interesting question! 🤔', 'I\'ve been wondering the same thing!', 'Let me share my thoughts on that...'],
            Mike: ['Great question! Here\'s what I think...', 'I\'ve got some ideas about that! 💡', 'Hmm, let me consider that...'],
            Emma: ['Ooh, good question! I think...', 'I\'d love to discuss that! 💫', 'That\'s worth exploring!'],
            James: ['Excellent question! My take is...', 'Let me break that down... 🎯', 'Good point to bring up!']
        }
    },
    agreement: {
        keywords: ['yes', 'yeah', 'yep', 'sure', 'okay', 'ok', 'agree', 'right', 'correct', 'exactly'],
        responses: {
            Alex: ['Glad we\'re on the same page! 👍', 'Exactly! I agree completely', 'Yes, that\'s the right approach!'],
            Sarah: ['I knew you\'d get it! 🎉', 'Yes! We think alike!', 'Absolutely! Great minds!'],
            Mike: ['Yeah! That\'s what I\'m talking about! 🙌', 'Right on! Let\'s do this!', 'Exactly my thoughts!'],
            Emma: ['I\'m so glad you agree! ⭐', 'Yes! This is exciting!', 'Perfect! We\'re aligned!'],
            James: ['Agreed! Let\'s move forward! 💪', 'Yes! Good decision!', 'Right! That makes sense!']
        }
    },
    thanks: {
        keywords: ['thank', 'thanks', 'appreciate', 'grateful'],
        responses: {
            Alex: ['You\'re welcome! Happy to help! 😊', 'Anytime! That\'s what I\'m here for!', 'No problem at all!'],
            Sarah: ['Of course! Always happy to help! 💖', 'You\'re so welcome!', 'My pleasure!'],
            Mike: ['No worries! Glad I could help! 👊', 'Anytime! We\'re a team!', 'You got it!'],
            Emma: ['Aww, you\'re welcome! 🌸', 'Happy to contribute!', 'Always here for you!'],
            James: ['You\'re welcome! Let\'s keep going! 🚀', 'No problem! Teamwork!', 'Glad to help out!']
        }
    },
    ideas: {
        keywords: ['think', 'idea', 'suggest', 'propose', 'maybe', 'should', 'could'],
        responses: {
            Alex: ['I like where you\'re going with this! 💡', 'That\'s a solid idea!', 'Interesting approach! Let\'s explore it'],
            Sarah: ['Ooh I love that idea! ✨', 'That\'s brilliant!', 'You always have the best ideas!'],
            Mike: ['That\'s genius! 🚀', 'I\'m totally on board with that!', 'Smart thinking!'],
            Emma: ['What a creative idea! 🎨', 'I hadn\'t thought of that!', 'That could really work!'],
            James: ['Strategic thinking! I like it! 🎯', 'That\'s worth trying!', 'Good suggestion!']
        }
    },
    work: {
        keywords: ['work', 'project', 'task', 'doing', 'build', 'create', 'develop'],
        responses: {
            Alex: ['Let\'s collaborate on that! 🤝', 'I can help with that project!', 'Count me in for this work!'],
            Sarah: ['I\'d love to work on that with you! 💼', 'Let\'s make it happen!', 'Great project idea!'],
            Mike: ['Let\'s build something awesome! 🛠️', 'I\'m ready to contribute!', 'This sounds exciting!'],
            Emma: ['I\'m excited to work on this! ⚡', 'Let\'s create something amazing!', 'Team effort!'],
            James: ['Let\'s plan this out! 📋', 'I\'ll get started on my part!', 'Good project scope!']
        }
    },
    default: {
        keywords: [],
        responses: {
            Alex: ['I hear you! 👍', 'That makes sense!', 'Interesting point!', 'Tell me more!'],
            Sarah: ['Absolutely! 💯', 'I get what you mean!', 'That\'s so true!', 'Good point!'],
            Mike: ['Totally! 🤙', 'I feel you!', 'Makes sense to me!', 'Fair enough!'],
            Emma: ['I understand! 💫', 'That resonates with me!', 'Good observation!', 'I see your point!'],
            James: ['Noted! 📝', 'That\'s fair!', 'Good insight!', 'I\'m listening!']
        }
    }
};

function getContextualResponse(botName, userMessage) {
    const message = userMessage.toLowerCase();
    
    // Check each pattern
    for (const [category, pattern] of Object.entries(responsePatterns)) {
        if (category === 'default') continue;
        
        for (const keyword of pattern.keywords) {
            if (message.includes(keyword)) {
                const responses = pattern.responses[botName];
                return responses[Math.floor(Math.random() * responses.length)];
            }
        }
    }
    
    // Default responses if no pattern matches
    const defaultResponses = responsePatterns.default.responses[botName];
    return defaultResponses[Math.floor(Math.random() * defaultResponses.length)];
}

async function sendBotReply(room, botName, userMessage, io) {
    const role = await getUserRole(botName);
    const text = getContextualResponse(botName, userMessage);
    
    const msg = await saveMessage({
        room,
        username: botName,
        role,
        text
    });
    
    io.to(room).emit('chat_message', msg);
}

io.on('connection', (socket) => {
    console.log('New socket connected', socket.id);

    socket.on('join', async ({ username, room }) => {
        if (!username || !room) return;

        username = username.trim();
        room = room.trim();

        console.log(`User ${username} joining room: ${room}`);

        onlineUsers.set(socket.id, { username, room });
        await upsertUserPresence(username, room, true);

        socket.join(room);

        const role = await setUserRole(username);

        const users = await getRoomUsers(room);
        io.to(room).emit('presence', users);

        const history = await getRecentMessages(room, 50);
        console.log(`Loaded ${history.length} messages for room ${room}`);
        socket.emit('chat_history', history);

        io.to(room).emit('system_message', {
            text: `${username} joined the room`,
            timestamp: Date.now()
        });

        socket.emit('role', role);
    });

    socket.on('leave_room', async ({ room }) => {
        const info = onlineUsers.get(socket.id);
        if (!info) return;

        const { username } = info;
        
        socket.leave(room);
        await removeUserPresence(username, room);

        const users = await getRoomUsers(room);
        io.to(room).emit('presence', users);

        io.to(room).emit('system_message', {
            text: `${username} left the room`,
            timestamp: Date.now()
        });
    });

    socket.on('chat_message', async ({ text }) => {
        const info = onlineUsers.get(socket.id);
        if (!info) return;
        if (!text || !text.trim()) return;

        const { username, room } = info;
        const role = await getUserRole(username);

        const msg = await saveMessage({
            room,
            username,
            role,
            text: text.trim()
        });

        console.log(`Message saved: ${username} in ${room}: "${text.trim()}"`);

        io.to(room).emit('chat_message', msg);

        // Auto-reply from bots if user is not a bot
        if (!botUsers.includes(username)) {
            // Check if this is a DM room
            const isDM = room.startsWith('dm-');
            
            if (isDM) {
                // Extract the other user from DM room name (format: dm-user1-user2)
                const roomParts = room.replace('dm-', '').split('-');
                const otherUser = roomParts.find(u => u !== username);
                
                // If the other user is a bot, make them reply
                if (otherUser && botUsers.includes(otherUser)) {
                    const delay = Math.random() * 1500 + 800; // Faster in DM: 0.8-2.3s
                    
                    setTimeout(() => {
                        sendBotReply(room, otherUser, text.trim(), io);
                    }, delay);
                }
            } else {
                // Group chat - get online bots in the room
                const roomUsers = await getRoomUsers(room);
                const onlineBots = roomUsers
                    .map(u => u.username)
                    .filter(name => botUsers.includes(name));

                if (onlineBots.length > 0) {
                    // Random delay between 1-3 seconds for more realistic feel
                    const delay = Math.random() * 2000 + 1000;
                    
                    setTimeout(async () => {
                        // Randomly pick 1-2 bots to reply
                        const numReplies = Math.random() > 0.5 ? 1 : 2;
                        const shuffled = onlineBots.sort(() => 0.5 - Math.random());
                        const replyingBots = shuffled.slice(0, Math.min(numReplies, onlineBots.length));

                        for (let i = 0; i < replyingBots.length; i++) {
                            const botName = replyingBots[i];
                            // Stagger replies slightly
                            setTimeout(() => {
                                sendBotReply(room, botName, text.trim(), io);
                            }, i * 1500);
                        }
                    }, delay);
                }
            }
        }
    });

    socket.on('delete_message', async ({ id }) => {
        const info = onlineUsers.get(socket.id);
        if (!info) return;

        const { username, room } = info;
        const role = await getUserRole(username);
        
        // Get the message to check ownership
        const message = await getMessageById(id, room);
        if (!message) return;
        
        // Allow deletion if user is admin OR if it's their own message
        const canDelete = role === 'admin' || message.username === username;
        if (!canDelete) return;

        const deleted = await deleteMessage(id, room);
        if (deleted) {
            io.to(room).emit('delete_message', { id });
        }
    });

    socket.on('typing', () => {
        const info = onlineUsers.get(socket.id);
        if (!info) return;
        const { username, room } = info;

        socket.to(room).emit('typing', { username });
    });

    socket.on('stop_typing', () => {
        const info = onlineUsers.get(socket.id);
        if (!info) return;
        const { username, room } = info;

        socket.to(room).emit('stop_typing', { username });
    });

    socket.on('disconnect', async () => {
        const info = onlineUsers.get(socket.id);
        if (!info) return;

        const { username, room } = info;
        onlineUsers.delete(socket.id);

        await removeUserPresence(username, room);

        const users = await getRoomUsers(room);
        io.to(room).emit('presence', users);

        io.to(room).emit('system_message', {
            text: `${username} left the room`,
            timestamp: Date.now()
        });
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Real-time chat server listening on http://localhost:${PORT}`);
});