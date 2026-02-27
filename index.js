import { Client, GatewayIntentBits, Partials, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import fs from 'fs';
import http from 'http';

// Create a dummy HTTP server for Replit's port check
const server = http.createServer((req, res) => {
    res.writeHead(200);
    res.end('FTI Bot is running!');
});
server.listen(process.env.PORT || 5000, () => {
    console.log('Dummy server listening on port', process.env.PORT || 5000);
});

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.GuildMembers
    ],
    partials: [Partials.Channel, Partials.Message]
});

const STATS_FILE = './fti_stats.json';
let globalStats = {};

function loadStats() {
    if (fs.existsSync(STATS_FILE)) {
        try {
            globalStats = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
        } catch (e) {
            console.error("Error reading stats", e);
        }
    }
}

function saveStats() {
    fs.writeFileSync(STATS_FILE, JSON.stringify(globalStats, null, 2));
}

loadStats();

function updateStats(userId, isWin, role, totalPlayers) {
    if (!globalStats[userId]) {
        globalStats[userId] = { gamesPlayed: 0, wins: 0, losses: 0, imposterWins: 0, citizenWins: 0, xp: 0, level: 0 };
    }
    
    let st = globalStats[userId];
    st.gamesPlayed++;
    
    let xpGain = 0;
    if (!isWin) {
        st.losses++;
        xpGain = 10;
    } else {
        st.wins++;
        if (role === 'imposter') {
            st.imposterWins++;
            if (totalPlayers <= 5) xpGain = 13;
            else if (totalPlayers <= 10) xpGain = 27;
            else if (totalPlayers <= 20) xpGain = 52;
            else xpGain = 70;
        } else {
            st.citizenWins++;
            if (totalPlayers <= 5) xpGain = 10;
            else if (totalPlayers <= 10) xpGain = 20;
            else if (totalPlayers <= 20) xpGain = 40;
            else xpGain = 50;
        }
    }
    
    st.xp += xpGain;
    
    // Check level up
    let requiredXp = 100 + (Math.pow(st.level, 2) * 15);
    while (st.xp >= requiredXp) {
        st.xp -= requiredXp;
        st.level++;
        requiredXp = 100 + (Math.pow(st.level, 2) * 15);
    }
    
    saveStats();
}

const games = {};

client.on('clientReady', () => {
    console.log(`Logged in as ${client.user.tag}!`);
});

client.on('messageCreate', async (message) => {
    if (message.author.bot) return;
    if (!message.guild) return;

    if (message.content === '!start') {
        const embed = new EmbedBuilder()
            .setTitle("Xarunta Cayaaraha (Game Hub)")
            .setDescription("Kusoo dhawoow Xarunta Cayaaraha!\n\n**Cayaaraha diyaar ah:**\n• FTI (Find The Imposter)")
            .setColor(0x0099FF);
        
        return message.channel.send({ embeds: [embed] });
    }

    if (message.content === '!stats') {
        const userId = message.author.id;
        const st = globalStats[userId] || { gamesPlayed: 0, wins: 0, losses: 0, imposterWins: 0, citizenWins: 0, xp: 0, level: 0 };
        
        const embed = new EmbedBuilder()
            .setTitle(`📊 Stats: ${message.member ? message.member.displayName : message.author.username}`)
            .addFields(
                { name: 'Games Played', value: `${st.gamesPlayed}`, inline: true },
                { name: 'Wins', value: `${st.wins}`, inline: true },
                { name: 'Losses', value: `${st.losses}`, inline: true },
                { name: 'Imposter Wins', value: `${st.imposterWins}`, inline: true },
                { name: 'Citizen Wins', value: `${st.citizenWins}`, inline: true },
                { name: 'Level', value: `${st.level}`, inline: true },
                { name: 'XP', value: `${st.xp} / ${100 + Math.pow(st.level, 2) * 15}`, inline: true }
            )
            .setColor(0x00FF00);
            
        return message.channel.send({ embeds: [embed] });
    }

    if (message.content === '!leaderboard') {
        const sorted = Object.entries(globalStats).sort((a, b) => {
            if (b[1].wins !== a[1].wins) return b[1].wins - a[1].wins;
            return b[1].xp - a[1].xp;
        }).slice(0, 10);
        
        let desc = "";
        for (let i = 0; i < sorted.length; i++) {
            const [id, st] = sorted[i];
            let name = "Unknown User";
            try {
                const member = await message.guild.members.fetch(id);
                if (member) name = member.displayName;
            } catch (e) {
                name = `<@${id}>`;
            }
            desc += `${i + 1}. ${name} — ${st.wins} Wins — Level ${st.level}\n`;
        }
        
        if (!desc) desc = "Wali cidna ma ciyaarin!";
        
        const embed = new EmbedBuilder()
            .setTitle("🏆 Leaderboard (Top 10)")
            .setDescription(desc)
            .setColor(0xFFD700);
            
        return message.channel.send({ embeds: [embed] });
    }

    if (message.content === '!fti') {
        if (games[message.guild.id]) {
            return message.channel.send("Wax game ah ayaa horay uga socda server-kan hadda.");
        }

        await message.channel.send(`<@${message.author.id}> Fadlan dooro tirada ciyaartoyda (3 ilaa 25):`);
        
        const filter = m => m.author.id === message.author.id && !isNaN(m.content);
        const collector = message.channel.createMessageCollector({ filter, time: 60000 });

        collector.on('collect', async m => {
            const num = parseInt(m.content);
            if (num < 3 || num > 25) {
                return m.channel.send("Fadlan dooro tiro sax ah oo u dhaxeysa 3 ilaa 25.");
            }
            collector.stop('valid');
            startLobby(message.guild.id, message.channel.id, message.author.id, num);
        });

        collector.on('end', (collected, reason) => {
            if (reason !== 'valid') {
                message.channel.send("Waqtiga wuu dhamaaday, lama dooran tirada ciyaartoyda.");
            }
        });
    }
});

function getImposterCount(total) {
    if (total <= 6) return 1;
    if (total <= 11) return 2;
    if (total <= 18) return 3;
    return 4;
}

function getDiscussionTimer(alive) {
    if (alive <= 6) return 30;
    if (alive <= 11) return 60;
    return 200;
}

function getVotingTimer(alive) {
    if (alive <= 6) return 60;
    if (alive <= 11) return 90;
    return 120;
}

async function startLobby(guildId, channelId, hostId, requiredPlayers) {
    games[guildId] = {
        guildId,
        channelId,
        hostId,
        requiredPlayers,
        players: [hostId],
        alivePlayers: [],
        imposters: [],
        roles: {},
        votes: {},
        phase: 'lobby',
        day: 1,
        discussionTimer: null,
        votingTimer: null,
        voteMessageId: null,
        discussionMessageId: null,
        lockedChannelPermissions: null,
        intervals: []
    };

    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(channelId);

    const endTime = Math.floor(Date.now() / 1000) + 60;

    const embed = new EmbedBuilder()
        .setTitle("🕵️ FTI Lobby")
        .setDescription(`**Tirada loo baahan yahay:** ${requiredPlayers}\n**Ciyaartoyda ku biirtay:** 1/${requiredPlayers}\n\n**Waqtiga dhiman:** <t:${endTime}:R>`)
        .setColor(0x00FF00);

    const joinBtn = new ButtonBuilder().setCustomId('join_game').setLabel('Ku Biir').setStyle(ButtonStyle.Success);
    const leaveBtn = new ButtonBuilder().setCustomId('leave_game').setLabel('Ka Bax').setStyle(ButtonStyle.Danger);
    const row1 = new ActionRowBuilder().addComponents(joinBtn, leaveBtn);

    const descBtn = new ButtonBuilder().setCustomId('desc_game').setLabel('Faahfaahin').setStyle(ButtonStyle.Secondary);
    const row2 = new ActionRowBuilder().addComponents(descBtn);

    const msg = await channel.send({ embeds: [embed], components: [row1, row2] });
    games[guildId].lobbyMessageId = msg.id;

    const lobbyTimeout = setTimeout(async () => {
        const game = games[guildId];
        if (!game || game.phase !== 'lobby') return;
        
        if (game.players.length < game.requiredPlayers) {
            channel.send("Tirada ciyaartoyda looma helin waqtigii loogu talagalay. Ciyaarta waa la baajiyay.");
            delete games[guildId];
            if (msg) msg.delete().catch(()=> { });
        }
    }, 60000);

    games[guildId].intervals.push(lobbyTimeout);
}

function updateLobbyEmbed(guildId) {
    const game = games[guildId];
    if (!game || game.phase !== 'lobby') return;

    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(game.channelId);

    let displayNames = [];
    for (const pid of game.players) {
        const member = guild.members.cache.get(pid);
        displayNames.push(member ? member.displayName : `<@${pid}>`);
    }

    channel.messages.fetch(game.lobbyMessageId).then(msg => {
        const oldEmbed = msg.embeds[0];
        const newEmbed = EmbedBuilder.from(oldEmbed)
            .setDescription(`**Tirada loo baahan yahay:** ${game.requiredPlayers}\n**Ciyaartoyda ku biirtay:** ${game.players.length}/${game.requiredPlayers}\n\n**Ciyaartoyda:**\n${displayNames.join(', ')}\n\n${oldEmbed.description.split('\n\n').pop()}`);

        msg.edit({ embeds: [newEmbed] }).catch(() => {});
    }).catch(() => {});

    if (game.players.length >= game.requiredPlayers) {
        for (const t of game.intervals) clearTimeout(t);
        channel.messages.fetch(game.lobbyMessageId).then(m => m.delete().catch(()=> {})).catch(()=>{});
        assignRolesAndStart(guildId);
    }
}

async function assignRolesAndStart(guildId) {
    const game = games[guildId];
    game.phase = 'starting';
    game.alivePlayers = [...game.players];

    let shuffled = [...game.players].sort(() => 0.5 - Math.random());
    
    const imposterCount = getImposterCount(game.requiredPlayers);
    for (let i = 0; i < imposterCount; i++) {
        const pid = shuffled.pop();
        game.imposters.push(pid);
        game.roles[pid] = "imposter";
    }

    for (const pid of shuffled) {
        game.roles[pid] = "citizen";
    }

    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(game.channelId);

    let failedDMs = [];

    for (const pid of game.players) {
        const role = game.roles[pid];
        const member = guild.members.cache.get(pid);
        if (!member) continue;

        let dmText = "";
        if (role === "citizen") {
            dmText = "Waxaad tahay **Citizen**. Soo hel Imposter-ka.";
        } else {
            dmText = "Waxaad tahay **Imposter**.";
            if (game.imposters.length > 1) {
                const otherImposters = game.imposters.filter(id => id !== pid).map(id => {
                    const m = guild.members.cache.get(id);
                    return m ? m.displayName : "Unknown";
                });
                dmText += `\nImposters-ka kale waa: ${otherImposters.join(", ")}`;
            }
        }

        try {
            await member.send(dmText);
        } catch (e) {
            failedDMs.push(member.displayName);
        }
    }

    if (failedDMs.length > 0) {
        await channel.send(`⚠️ Digniin: Ma awoodin inaan DM u diro ciyaartoydan: ${failedDMs.join(", ")}. Fadlan DM-kiina furta!`);
    }

    await channel.send("Doorkiina waa la idiin soo diray DM-ka.");

    setTimeout(() => {
        startDiscussion(guildId);
    }, 10000);
}

async function startDiscussion(guildId) {
    const game = games[guildId];
    if(!game) return;
    
    game.phase = 'discussion';
    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(game.channelId);

    const timer = getDiscussionTimer(game.alivePlayers.length);
    const endTime = Math.floor(Date.now() / 1000) + timer;

    const mentions = game.alivePlayers.map(id => `<@${id}>`).join(' ');

    const embed = new EmbedBuilder()
        .setTitle(`🗣️ Waqtiga Wada-hadalka (Maalin ${game.day})`)
        .setDescription(`Wada-hadalka waa furanyahay!\n\nWaqtiga dhiman: <t:${endTime}:R>`)
        .setColor(0x00BFFF);

    const msg = await channel.send({ content: mentions, embeds: [embed] });
    game.discussionMessageId = msg.id;

    const t = setTimeout(() => {
        msg.delete().catch(()=>{});
        startVoting(guildId);
    }, timer * 1000);
    game.intervals.push(t);
}

async function startVoting(guildId, isRevote = false, tiedPlayers = []) {
    const game = games[guildId];
    if(!game) return;

    game.phase = 'voting';
    game.votes = {}; 
    
    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(game.channelId);

    if (!isRevote) {
        const everyone = guild.roles.everyone;
        const currentPerms = channel.permissionsFor(everyone).has('SendMessages');
        game.lockedChannelPermissions = currentPerms;
        await channel.permissionOverwrites.edit(everyone, { SendMessages: false });
    }

    const timer = getVotingTimer(game.alivePlayers.length);
    const endTime = Math.floor(Date.now() / 1000) + timer;

    const embed = new EmbedBuilder()
        .setTitle(isRevote ? "⚖️ Waqtiga Codeynta (Revote)" : "🗳️ Waqtiga Codeynta")
        .setDescription(`Fadlan u codee qofka aad aaminsantahay inuu Imposter yahay.\nWaqtiga dhiman: <t:${endTime}:R>`)
        .setColor(0xFF4500);

    const rows = [];
    let currentRow = new ActionRowBuilder();
    
    const voters = isRevote ? game.alivePlayers.filter(p => !tiedPlayers.includes(p)) : game.alivePlayers;
    const candidates = isRevote ? tiedPlayers : game.alivePlayers;

    game.currentVoters = voters;
    game.currentCandidates = candidates;

    candidates.forEach((pid, index) => {
        if (index > 0 && index % 5 === 0) {
            rows.push(currentRow);
            currentRow = new ActionRowBuilder();
        }
        const member = guild.members.cache.get(pid);
        const name = member ? member.displayName : 'Unknown';
        
        currentRow.addComponents(
            new ButtonBuilder()
                .setCustomId(`vote_${pid}`)
                .setLabel(name)
                .setStyle(ButtonStyle.Danger)
        );
    });
    if (currentRow.components.length > 0) rows.push(currentRow);

    const msg = await channel.send({ embeds: [embed], components: rows });
    game.voteMessageId = msg.id;

    game.votingTimeout = setTimeout(() => {
        processVotes(guildId);
    }, timer * 1000);
}

async function processVotes(guildId) {
    const game = games[guildId];
    if(!game) return;

    if (game.votingTimeout) clearTimeout(game.votingTimeout);

    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(game.channelId);

    if (game.lockedChannelPermissions !== null) {
        const everyone = guild.roles.everyone;
        await channel.permissionOverwrites.edit(everyone, { SendMessages: game.lockedChannelPermissions });
        game.lockedChannelPermissions = null;
    }

    channel.messages.fetch(game.voteMessageId).then(m => m.delete().catch(()=>{})).catch(()=>{});

    let voteCounts = {};
    game.currentCandidates.forEach(c => voteCounts[c] = 0);
    
    let resultLines = [];
    for (const [voterId, targetId] of Object.entries(game.votes)) {
        const voter = guild.members.cache.get(voterId);
        const target = guild.members.cache.get(targetId);
        if(voter && target) {
            resultLines.push(`**${voter.displayName}** waxay u codeeyeen **${target.displayName}**`);
        }
        voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
    }

    if (resultLines.length === 0) {
        resultLines.push("Cidna ma codeyn!");
    }

    const resultsEmbed = new EmbedBuilder()
        .setTitle("📊 Natiijada Codeynta")
        .setDescription(resultLines.join("\n"))
        .setColor(0x8A2BE2);
    
    await channel.send({ embeds: [resultsEmbed] });

    let maxVotes = 0;
    let highestVoted = [];
    for (const [targetId, count] of Object.entries(voteCounts)) {
        if (count > maxVotes) {
            maxVotes = count;
            highestVoted = [targetId];
        } else if (count === maxVotes && count > 0) {
            highestVoted.push(targetId);
        }
    }

    if (maxVotes === 0) {
        await channel.send("Cidna lama saarin maadaama aan la codeyn.");
        checkWinCondition(guildId);
        return;
    }

    if (highestVoted.length > 1) {
        await channel.send("Waa bareejo (Tie)! Waxaa dib loo codeynayaa dadkii la isku heystay.");
        setTimeout(() => {
            startVoting(guildId, true, highestVoted);
        }, 3000);
        return;
    }

    const targetId = highestVoted[0];
    eliminatePlayer(guildId, targetId);
}

async function eliminatePlayer(guildId, targetId) {
    const game = games[guildId];
    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(game.channelId);

    const role = game.roles[targetId];
    game.alivePlayers = game.alivePlayers.filter(id => id !== targetId);

    const roleName = role === "imposter" ? "Imposter 🔪" : "Citizen 🧑‍🌾";
    const embed = new EmbedBuilder()
        .setTitle("❌ Player Eliminated")
        .setDescription(`<@${targetId}> waa la saaray.\nDoorkiisu wuxuu ahaa: **${roleName}**`)
        .setColor(0xDC143C);

    await channel.send({ embeds: [embed] });

    checkWinCondition(guildId);
}

async function checkWinCondition(guildId) {
    const game = games[guildId];
    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(game.channelId);

    let impostersAlive = 0;
    let citizensAlive = 0;

    for (const pid of game.alivePlayers) {
        if (game.roles[pid] === "imposter") impostersAlive++;
        else citizensAlive++;
    }

    if (impostersAlive === 0) {
        await endGame(guildId, "citizens");
    } else if (impostersAlive >= citizensAlive) {
        await endGame(guildId, "imposters");
    } else {
        game.day++;
        startDiscussion(guildId);
    }
}

async function endGame(guildId, winners) {
    const game = games[guildId];
    const guild = client.guilds.cache.get(guildId);
    const channel = guild.channels.cache.get(game.channelId);

    for (const pid of game.players) {
        const isWin = (winners === "citizens" && game.roles[pid] === "citizen") || 
                      (winners === "imposters" && game.roles[pid] === "imposter");
        updateStats(pid, isWin, game.roles[pid], game.requiredPlayers);
    }

    let roleList = game.players.map(pid => {
        const member = guild.members.cache.get(pid);
        const name = member ? member.displayName : "Unknown";
        const roleName = game.roles[pid] === "imposter" ? "🔪 Imposter" : "🧑‍🌾 Citizen";
        return `${name} - ${roleName}`;
    }).join("\n");

    const embed = new EmbedBuilder()
        .setTitle(winners === "citizens" ? "🎉 Citizens Ayaa Badiyay!" : "😈 Imposters Ayaa Badiyay!")
        .setDescription(`Ciyaarta waa dhamaatay.\n\n**Doorarka Ciyaartoyda:**\n${roleList}`)
        .setColor(winners === "citizens" ? 0x00FF00 : 0xFF0000);

    await channel.send({ content: "@everyone Ciyaarta waa soo idlaatay!", embeds: [embed] });

    for (const t of game.intervals) clearTimeout(t);
    if(game.votingTimeout) clearTimeout(game.votingTimeout);
    
    if (game.lockedChannelPermissions !== null) {
        const everyone = guild.roles.everyone;
        channel.permissionOverwrites.edit(everyone, { SendMessages: game.lockedChannelPermissions }).catch(()=>{});
    }

    delete games[guildId];
}

client.on('interactionCreate', async interaction => {
    if (!interaction.isButton()) return;

    const { guildId, channelId, member, customId } = interaction;
    const game = games[guildId];

    if (customId === 'desc_game') {
        const text = `🎭 **Find The Imposter (FTI)**\n\nKu soo dhawoow ciyaarta maskaxda & khiyaanada ugu kulul Discord-ka! 🔥\nFTI waa game aad ku tijaabin karto garaadkaaga, xeeladdaada, iyo sida aad dadka u akhrisan karto.\n\n👥 Noqo Citizen oo soo hel Imposter-ka…\n🕵🏾 Ama noqo Imposter oo ku dhex milan shacabka adiga oo aan lagu ogaan!\n\nKu kasbo:\n🏆 Wins\n⭐ XP\n📊 Levels\n🥇 Leaderboard global ah oo aad kula tartamayso dhammaan servers-ka!\n\nCiyaar kasta waa dagaal maskaxeed. Hal qalad… waad baxday. 😈\nMa tahay qofka ugu xeel dheer? Mise adigaa lagu khiyaameyn doonaa?\n\n🔥 Ku biir hadda oo muuji awoodaada!`;
        return interaction.reply({ content: text, ephemeral: true });
    }

    if (!game) {
        return interaction.reply({ content: "Ciyaartan waqtigeeda wuu dhacay.", ephemeral: true });
    }

    if (customId === 'join_game') {
        if (game.phase !== 'lobby') {
            return interaction.reply({ content: "Ciyaarta horay ayay u bilaabatay.", ephemeral: true });
        }
        if (game.players.includes(member.id)) {
            return interaction.reply({ content: "Horay ayaad ugu biirtay!", ephemeral: true });
        }
        if (game.players.length >= game.requiredPlayers) {
            return interaction.reply({ content: "Ciyaarta waa buuxdaa.", ephemeral: true });
        }
        game.players.push(member.id);
        await interaction.reply({ content: "Waad ku biirtay!", ephemeral: true });
        updateLobbyEmbed(guildId);
        return;
    }

    if (customId === 'leave_game') {
        if (game.phase !== 'lobby') {
            return interaction.reply({ content: "Ciyaarta horay ayay u bilaabatay. Kama bixi kartid hadda.", ephemeral: true });
        }
        if (!game.players.includes(member.id)) {
            return interaction.reply({ content: "Kuma jirtid ciyaarta.", ephemeral: true });
        }
        if (game.hostId === member.id) {
            return interaction.reply({ content: "Host-ka kama bixi karo ciyaarta!", ephemeral: true });
        }
        game.players = game.players.filter(id => id !== member.id);
        await interaction.reply({ content: "Ciyaarta waad ka baxday.", ephemeral: true });
        updateLobbyEmbed(guildId);
        return;
    }

    if (customId.startsWith('vote_')) {
        if (game.phase !== 'voting') {
            return interaction.reply({ content: "Waqtiga codeynta wuu dhamaaday ama ma bilaaban.", ephemeral: true });
        }
        if (!game.currentVoters.includes(member.id)) {
            return interaction.reply({ content: "Xaq uma lihid inaad codeyso hadda.", ephemeral: true });
        }
        if (game.votes[member.id]) {
            return interaction.reply({ content: "Horay ayaad u codeysay.", ephemeral: true });
        }
        
        const targetId = customId.split('_')[1];
        game.votes[member.id] = targetId;
        
        const targetMember = interaction.guild.members.cache.get(targetId);
        await interaction.reply({ content: `Waxaad u codeysay **${targetMember ? targetMember.displayName : 'Unknown'}**`, ephemeral: true });

        if (Object.keys(game.votes).length >= game.currentVoters.length) {
            processVotes(guildId);
        }
        return;
    }
});

client.login(process.env.DISCORD_TOKEN);