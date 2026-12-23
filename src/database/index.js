import { AsyncLocalStorage } from 'node:async_hooks';
import { DataTypes, Sequelize, UniqueConstraintError } from 'sequelize';
import { database, demoMode } from '../config/index.js';
import {
  DEFAULT_ROLE_DEFINITIONS,
  setRoleDefinitions,
} from '../config/rbac.js';
import { defineModels } from './models.js';

const { host, port, name, user, password } = database;
if (!/^[A-Za-z0-9_]+$/.test(name)) {
  throw new Error('ARCI_DB_NAME may only contain letters, digits and underscores.');
}

if (process.env.NODE_ENV === 'test') {
  const admin = new Sequelize({
    dialect: 'mysql',
    host,
    port,
    username: user,
    password,
    logging: false,
  });
  await admin.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await admin.query(
    `CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );
  await admin.close();
}

export const sequelize = new Sequelize({
  dialect: 'mysql',
  host,
  port,
  database: name,
  username: user,
  password,
  logging: false,
  define: {
    timestamps: false,
    charset: 'utf8mb4',
    collate: 'utf8mb4_0900_ai_ci',
  },
  dialectOptions: {
    supportBigNumbers: true,
    bigNumberStrings: false,
  },
  pool: { max: 10, min: 0, acquire: 30_000, idle: 10_000 },
});

export const {
  Settings,
  User,
  Session,
  Application,
  Survey,
  Response,
  Reward,
  RewardRule,
  RewardRedemption,
  ActivityLog,
  RbacRole,
} = defineModels(sequelize);

await sequelize.sync();

const queryInterface = sequelize.getQueryInterface();
const userColumns = await queryInterface.describeTable('users');
if (!userColumns.adminRole) {
  await queryInterface.addColumn('users', 'adminRole', {
    type: DataTypes.STRING(40),
    allowNull: false,
    defaultValue: 'none',
  });
} else if (/^enum/i.test(String(userColumns.adminRole.type ?? ''))) {
  await queryInterface.changeColumn('users', 'adminRole', {
    type: DataTypes.STRING(40),
    allowNull: false,
    defaultValue: 'none',
  });
}
if (!userColumns.status) {
  await queryInterface.addColumn('users', 'status', {
    type: DataTypes.ENUM('active', 'suspended'),
    allowNull: false,
    defaultValue: 'active',
  });
}

const rbacNow = new Date().toISOString();
for (const def of DEFAULT_ROLE_DEFINITIONS) {
  await RbacRole.findOrCreate({
    where: { id: def.id },
    defaults: {
      id: def.id,
      label: def.label,
      description: def.description,
      level: def.level,
      permissions: def.permissions,
      isSystem: true,
      createdAt: rbacNow,
      updatedAt: rbacNow,
    },
  });
}
const existingRbacRoles = await RbacRole.findAll({ raw: true });
setRoleDefinitions(existingRbacRoles);

const activeTransaction = new AsyncLocalStorage();

export function currentTransaction() {
  return activeTransaction.getStore();
}

export function tx() {
  const transaction = currentTransaction();
  return transaction ? { transaction } : {};
}

// Keep writes atomic across pooled connections so concurrent requests cannot interleave.
export function transaction(work) {
  const existing = currentTransaction();
  if (existing) return work();
  return sequelize.transaction(active =>
    activeTransaction.run(active, () => work()),
  );
}

export function isUniqueError(error) {
  return (
    error instanceof UniqueConstraintError ||
    error?.name === 'SequelizeUniqueConstraintError' ||
    error?.original?.code === 'ER_DUP_ENTRY'
  );
}

const beforeCloseHandlers = [];

export function registerBeforeClose(handler) {
  if (typeof handler === 'function') {
    beforeCloseHandlers.push(handler);
  }
}

export async function closeDatabase() {
  await Promise.allSettled(beforeCloseHandlers.map(fn => fn()));
  await sequelize.close();
}

await transaction(async () => {
  const mode = demoMode ? 'demo' : 'live';
  const [setting] = await Settings.findOrCreate({
    where: { key: 'mode' },
    defaults: { value: mode },
    transaction: currentTransaction(),
  });
  if (setting.value !== mode) {
    throw new Error(
      'Use separate ARCI_DB_NAME databases for demo and live accounts.',
    );
  }
});
