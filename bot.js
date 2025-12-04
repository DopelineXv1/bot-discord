const { Client, GatewayIntentBits, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, REST, Routes, SlashCommandBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder } = require('discord.js');
const fs = require('fs');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
  ],
});

const TOKEN = 'TOKEN BOT';
const CLIENT_ID = 'ID BOT';
const BACKUP_FILE = './role_backup.json';

const commands = [
  new SlashCommandBuilder()
    .setName('backup')
    .setDescription('สำรองยศทั้งหมดในเซิร์ฟเวอร์นี้')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  
  new SlashCommandBuilder()
    .setName('backup-select')
    .setDescription('เลือกยศที่ต้องการสำรอง')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  
  new SlashCommandBuilder()
    .setName('cr-role')
    .setDescription('สร้างยศจาก Role ID ของเซิร์ฟเวอร์เก่า')
    .addStringOption(option =>
      option.setName('role_ids')
        .setDescription('Role IDs (คั่นด้วยช่องว่าง) เช่น: 123456 789012')
        .setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  
  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('สร้างปุ่มรับยศจากเซิร์ฟเวอร์เดิม')
    .addStringOption(option =>
      option.setName('server_id')
        .setDescription('Server ID ของเซิร์ฟเวอร์เก่า')
        .setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  
  new SlashCommandBuilder()
    .setName('listbackups')
    .setDescription('ดูรายการ backup ทั้งหมด')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
];

async function registerCommands() {
  try {
    const rest = new REST({ version: '10' }).setToken(TOKEN);
    
    await rest.put(
      Routes.applicationCommands(CLIENT_ID),
      { body: commands },
    );
    
    console.log('✅ ');
  } catch (error) {
    console.error('❌ ล้มเหลว:', error);
  }
}


async function backupRoles(guild) {
  try {
    const members = await guild.members.fetch();
    const backup = {
      guildId: guild.id,
      guildName: guild.name,
      timestamp: new Date().toISOString(),
      members: [],
    };

    members.forEach(member => {
      if (!member.user.bot) {
        const roles = member.roles.cache
          .filter(role => role.id !== guild.id)
          .map(role => ({
            id: role.id,
            name: role.name,
            color: role.color,
            position: role.position,
          }));

        backup.members.push({
          userId: member.user.id,
          username: member.user.tag,
          roles: roles,
        });
      }
    });

    let allBackups = [];
    if (fs.existsSync(BACKUP_FILE)) {
      const data = fs.readFileSync(BACKUP_FILE, 'utf8');
      allBackups = JSON.parse(data);
    }

    allBackups = allBackups.filter(b => b.guildId !== guild.id);
    allBackups.push(backup);

    fs.writeFileSync(BACKUP_FILE, JSON.stringify(allBackups, null, 2));

    return backup;
  } catch (error) {
    console.error('Error backing up roles:', error);
    throw error;
  }
}

async function backupSelectedRoles(guild, selectedRoleIds) {
  try {
    const members = await guild.members.fetch();
    const backup = {
      guildId: guild.id,
      guildName: guild.name,
      timestamp: new Date().toISOString(),
      members: [],
      selectedRoles: selectedRoleIds,
    };

    members.forEach(member => {
      if (!member.user.bot) {
        const roles = member.roles.cache
          .filter(role => role.id !== guild.id && selectedRoleIds.includes(role.id))
          .map(role => ({
            id: role.id,
            name: role.name,
            color: role.color,
            position: role.position,
          }));

        if (roles.length > 0) {
          backup.members.push({
            userId: member.user.id,
            username: member.user.tag,
            roles: roles,
          });
        }
      }
    });

    let allBackups = [];
    if (fs.existsSync(BACKUP_FILE)) {
      const data = fs.readFileSync(BACKUP_FILE, 'utf8');
      allBackups = JSON.parse(data);
    }

    allBackups = allBackups.filter(b => b.guildId !== guild.id);
    allBackups.push(backup);

    fs.writeFileSync(BACKUP_FILE, JSON.stringify(allBackups, null, 2));

    return backup;
  } catch (error) {
    console.error('Error backing up selected roles:', error);
    throw error;
  }
}

async function restoreUserRoles(member, sourceGuildId) {
  try {
    if (!fs.existsSync(BACKUP_FILE)) {
      throw new Error('ไม่พบไฟล์ backup');
    }

    const data = fs.readFileSync(BACKUP_FILE, 'utf8');
    const allBackups = JSON.parse(data);
    const backup = allBackups.find(b => b.guildId === sourceGuildId);

    if (!backup) {
      throw new Error('ไม่พบข้อมูล backup ของเซิร์ฟเวอร์นั้น');
    }

    const userData = backup.members.find(m => m.userId === member.user.id);
    
    if (!userData || userData.roles.length === 0) {
      return { success: false, message: 'ไม่พบยศเดิมของคุณในเซิร์ฟเวอร์นั้น' };
    }

    const currentRoles = new Map();
    member.guild.roles.cache.forEach(role => {
      currentRoles.set(role.name, role);
    });

    let addedCount = 0;
    let notFoundCount = 0;
    const addedRoles = [];
    const notFoundRoles = [];

    for (const roleData of userData.roles) {
      const role = currentRoles.get(roleData.name);
      
      if (role && !member.roles.cache.has(role.id)) {
        try {
          await member.roles.add(role);
          addedCount++;
          addedRoles.push(roleData.name);
        } catch (err) {
          console.error(`Cannot add role ${roleData.name}:`, err.message);
        }
      } else if (!role) {
        notFoundCount++;
        notFoundRoles.push(roleData.name);
      }
    }

    return { 
      success: true, 
      addedCount, 
      notFoundCount,
      addedRoles,
      notFoundRoles
    };
  } catch (error) {
    console.error('Error restoring user roles:', error);
    throw error;
  }
}

client.once('ready', async () => {
  console.log(`✅ บอทออนไลน์แล้ว: ${client.user.tag}`);
  console.log('คำสั่งที่ใช้ได้:');
  console.log('/backup - สำรองยศทั้งหมด');
  console.log('/backup-select - เลือกยศที่ต้องการสำรอง');
  console.log('/cr-role - สร้างยศจาก Role ID');
  console.log('/setup - สร้างปุ่มรับยศ');
  console.log('/listbackups - ดูรายการ backup');
  
  await registerCommands();
});

client.on('interactionCreate', async interaction => {
  if (interaction.isChatInputCommand()) {
    const { commandName } = interaction;

    if (commandName === 'backup') {
      await interaction.deferReply();

      try {
        const backup = await backupRoles(interaction.guild);
        
        const embed = new EmbedBuilder()
          .setColor(0x00ff00)
          .setTitle('✅ สำรองยศเรียบร้อย')
          .setDescription(`สำรองยศของสมาชิก ${backup.members.length} คน`)
          .addFields(
            { name: 'เซิร์ฟเวอร์', value: backup.guildName },
            { name: 'Server ID', value: `\`${backup.guildId}\`` },
            { name: 'เวลา', value: new Date(backup.timestamp).toLocaleString('th-TH') }
          );

        await interaction.editReply({ embeds: [embed] });
      } catch (error) {
        await interaction.editReply(`❌ เกิดข้อผิดพลาด: ${error.message}`);
      }
    }

    if (commandName === 'backup-select') {
      await interaction.deferReply();

      try {
        const roles = interaction.guild.roles.cache
          .filter(role => role.id !== interaction.guild.id && !role.managed)
          .sort((a, b) => b.position - a.position)
          .first(25); // Discord จำกัด select menu ไว้ที่ 25 ตัวเลือก

        if (roles.length === 0) {
          return interaction.editReply('❌ ไม่พบยศที่สามารถสำรองได้');
        }

        const options = roles.map(role => 
          new StringSelectMenuOptionBuilder()
            .setLabel(role.name)
            .setDescription(`Position: ${role.position}`)
            .setValue(role.id)
        );

        const selectMenu = new StringSelectMenuBuilder()
          .setCustomId('select_roles_backup')
          .setPlaceholder('เลือกยศที่ต้องการสำรอง')
          .setMinValues(1)
          .setMaxValues(roles.length)
          .addOptions(options);

        const row = new ActionRowBuilder().addComponents(selectMenu);

        const embed = new EmbedBuilder()
          .setColor(0x0099ff)
          .setTitle('🎯 เลือกยศที่ต้องการสำรอง')
          .setDescription('เลือกยศที่คุณต้องการสำรองจากเมนูด้านล่าง\nสามารถเลือกได้หลายยศพร้อมกัน')
          .setFooter({ text: 'หมายเหตุ: แสดงเฉพาะ 25 ยศแรก' });

        await interaction.editReply({ embeds: [embed], components: [row] });
      } catch (error) {
        await interaction.editReply(`❌ เกิดข้อผิดพลาด: ${error.message}`);
      }
    }

    if (commandName === 'cr-role') {
      await interaction.deferReply();

      const roleIdsStr = interaction.options.getString('role_ids');
      const roleIds = roleIdsStr.split(/\s+/).filter(id => id.length > 0);
      
      try {
        if (!fs.existsSync(BACKUP_FILE)) {
          return interaction.editReply('❌ ไม่พบไฟล์ backup');
        }

        const data = fs.readFileSync(BACKUP_FILE, 'utf8');
        const allBackups = JSON.parse(data);
        
        let createdRoles = [];
        let alreadyExists = [];
        let notFound = [];
        
        for (const roleId of roleIds) {
          let roleData = null;
          
          for (const backup of allBackups) {
            for (const member of backup.members) {
              const role = member.roles.find(r => r.id === roleId);
              if (role) {
                roleData = role;
                break;
              }
            }
            if (roleData) break;
          }
          
          if (!roleData) {
            notFound.push(roleId);
            continue;
          }
          
          const existingRole = interaction.guild.roles.cache.find(r => r.name === roleData.name);
          if (existingRole) {
            alreadyExists.push({ name: roleData.name, id: existingRole.id });
            continue;
          }
          
          try {
            const newRole = await interaction.guild.roles.create({
              name: roleData.name,
              color: roleData.color,
              position: Math.min(roleData.position, interaction.guild.roles.cache.size - 1),
              reason: `Created by role recovery bot from role ID: ${roleId}`
            });
            
            createdRoles.push({ name: newRole.name, id: newRole.id, oldId: roleId });
          } catch (err) {
            console.error(`Failed to create role ${roleData.name}:`, err);
            notFound.push(`${roleId} (${roleData.name})`);
          }
        }
        
        const embed = new EmbedBuilder()
          .setColor(createdRoles.length > 0 ? 0x00ff00 : 0xff9900)
          .setTitle('🎨 สร้างยศเสร็จสิ้น')
          .setTimestamp();
        
        if (createdRoles.length > 0) {
          embed.addFields({
            name: `✅ สร้างสำเร็จ (${createdRoles.length})`,
            value: createdRoles.map(r => `• **${r.name}** (<@&${r.id}>)`).join('\n').slice(0, 1024)
          });
        }
        
        if (alreadyExists.length > 0) {
          embed.addFields({
            name: `⚠️ มีอยู่แล้ว (${alreadyExists.length})`,
            value: alreadyExists.map(r => `• **${r.name}** (<@&${r.id}>)`).join('\n').slice(0, 1024)
          });
        }
        
        if (notFound.length > 0) {
          embed.addFields({
            name: `❌ ไม่พบในระบบ (${notFound.length})`,
            value: notFound.map(id => `• \`${id}\``).join('\n').slice(0, 1024)
          });
        }
        
        await interaction.editReply({ embeds: [embed] });
        
      } catch (error) {
        await interaction.editReply(`❌ เกิดข้อผิดพลาด: ${error.message}`);
      }
    }

    if (commandName === 'setup') {
      await interaction.deferReply();

      const sourceGuildId = interaction.options.getString('server_id');

      try {
        if (!fs.existsSync(BACKUP_FILE)) {
          return interaction.editReply('❌ ไม่พบไฟล์ backup');
        }

        const data = fs.readFileSync(BACKUP_FILE, 'utf8');
        const allBackups = JSON.parse(data);
        const backup = allBackups.find(b => b.guildId === sourceGuildId);

        if (!backup) {
          return interaction.editReply('❌ ไม่พบข้อมูล backup ของเซิร์ฟเวอร์นั้น');
        }

        const button = new ButtonBuilder()
          .setCustomId(`restore_roles_${sourceGuildId}`)
          .setLabel('🎭 รับยศจากเซิร์ฟเวอร์เดิม')
          .setStyle(ButtonStyle.Primary);

        const row = new ActionRowBuilder().addComponents(button);

        const embed = new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle('RESTORE ROLES')
          .setDescription(`คลิกปุ่มด้านล่างเพื่อรับยศของคุณจาก **${backup.guildName}**`)
          .setFooter({ text: '⚠️ หมายเหตุ: จะได้รับเฉพาะยศที่มีอยู่ในเซิร์ฟเวอร์นี้เท่านั้น' });

        await interaction.editReply({ embeds: [embed], components: [row] });
      } catch (error) {
        await interaction.editReply(`❌ เกิดข้อผิดพลาด: ${error.message}`);
      }
    }

    if (commandName === 'listbackups') {
      await interaction.deferReply();

      try {
        if (!fs.existsSync(BACKUP_FILE)) {
          return interaction.editReply('❌ ยังไม่มี backup ใดๆ');
        }

        const data = fs.readFileSync(BACKUP_FILE, 'utf8');
        const allBackups = JSON.parse(data);

        if (allBackups.length === 0) {
          return interaction.editReply('❌ ยังไม่มี backup ใดๆ');
        }

        const embed = new EmbedBuilder()
          .setColor(0x0099ff)
          .setTitle('📋 รายการ Backup ทั้งหมด')
          .setDescription('ใช้ Server ID เพื่อกู้คืนยศ');

        allBackups.forEach((backup, index) => {
          const backupType = backup.selectedRoles ? `(เลือก ${backup.selectedRoles.length} ยศ)` : '(ทั้งหมด)';
          embed.addFields({
            name: `${index + 1}. ${backup.guildName} ${backupType}`,
            value: `ID: \`${backup.guildId}\`\nสมาชิก: ${backup.members.length} คน\nเวลา: ${new Date(backup.timestamp).toLocaleString('th-TH')}`,
          });
        });

        await interaction.editReply({ embeds: [embed] });
      } catch (error) {
        await interaction.editReply(`❌ เกิดข้อผิดพลาด: ${error.message}`);
      }
    }
  }

  if (interaction.isStringSelectMenu()) {
    if (interaction.customId === 'select_roles_backup') {
      await interaction.deferReply();

      try {
        const selectedRoleIds = interaction.values;
        const selectedRoles = selectedRoleIds.map(id => 
          interaction.guild.roles.cache.get(id)
        ).filter(role => role);

        const backup = await backupSelectedRoles(interaction.guild, selectedRoleIds);

        const embed = new EmbedBuilder()
          .setColor(0x00ff00)
          .setTitle('✅ สำรองยศที่เลือกเรียบร้อย')
          .setDescription(`สำรองยศของสมาชิก ${backup.members.length} คน`)
          .addFields(
            { name: 'เซิร์ฟเวอร์', value: backup.guildName },
            { name: 'Server ID', value: `\`${backup.guildId}\`` },
            { name: 'ยศที่เลือก', value: `${selectedRoles.length} ยศ` },
            { name: 'รายการยศ', value: selectedRoles.map(r => `• ${r.name}`).join('\n').slice(0, 1024) || 'ไม่มี' },
            { name: 'เวลา', value: new Date(backup.timestamp).toLocaleString('th-TH') }
          );

        await interaction.editReply({ embeds: [embed], components: [] });
      } catch (error) {
        await interaction.editReply({ content: `❌ เกิดข้อผิดพลาด: ${error.message}`, components: [] });
      }
    }
  }

  if (interaction.isButton()) {
    if (interaction.customId.startsWith('restore_roles_')) {
      const sourceGuildId = interaction.customId.replace('restore_roles_', '');

      await interaction.deferReply({ ephemeral: true });

      try {
        const result = await restoreUserRoles(interaction.member, sourceGuildId);

        if (!result.success) {
          return interaction.editReply({
            content: `❌ ${result.message}`,
          });
        }

        if (result.addedCount === 0) {
          return interaction.editReply({
            content: '⚠️ คุณมียศเหล่านี้อยู่แล้วทั้งหมด หรือยศเดิมของคุณยังไม่ได้ถูกสร้างในเซิร์ฟเวอร์นี้',
          });
        }

        const embed = new EmbedBuilder()
          .setColor(0x00ff00)
          .setTitle('✅ รับยศสำเร็จ!')
          .setDescription(`คุณได้รับยศจากเซิร์ฟเวอร์เดิมแล้ว`)
          .addFields(
            { name: '✅ ยศที่ได้รับ', value: `${result.addedCount} ยศ` }
          );

        if (result.addedRoles.length > 0) {
          embed.addFields({
            name: '📝 รายการยศ',
            value: result.addedRoles.map(r => `• ${r}`).join('\n').slice(0, 1024)
          });
        }

        if (result.notFoundCount > 0) {
          embed.addFields({
            name: '⚠️ ยศที่ไม่พบ',
            value: `${result.notFoundCount} ยศ (ยังไม่ได้สร้างในเซิร์ฟเวอร์นี้)`
          });
        }

        await interaction.editReply({ embeds: [embed] });
      } catch (error) {
        console.error('Button interaction error:', error);
        await interaction.editReply({
          content: `❌ เกิดข้อผิดพลาด: ${error.message}`,
        });
      }
    }
  }
});

client.login(TOKEN);