import { DataTypes, Model } from 'sequelize';

// Sequelize mutates attribute definitions, so each model needs its own copy.
const primaryKey = () => ({
  type: DataTypes.STRING(64),
  primaryKey: true,
  allowNull: false,
});
const timestamp = () => DataTypes.STRING(40);

export function defineModels(sequelize) {
  class Settings extends Model {}
  Settings.init(
    {
      key: primaryKey(),
      value: { type: DataTypes.STRING(32), allowNull: false },
    },
    { sequelize, modelName: 'Settings', tableName: 'settings' },
  );

  class User extends Model {}
  User.init(
    {
      id: primaryKey(),
      name: { type: DataTypes.STRING(80), allowNull: false },
      email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
      password: { type: DataTypes.STRING(255), allowNull: true },
      googleSubject: {
        type: DataTypes.STRING(255),
        allowNull: true,
        unique: true,
      },
      role: {
        type: DataTypes.ENUM('respondent', 'individual', 'company'),
        allowNull: false,
        defaultValue: 'respondent',
      },
      adminRole: {
        type: DataTypes.STRING(40),
        allowNull: false,
        defaultValue: 'none',
      },
      status: {
        type: DataTypes.ENUM('active', 'suspended'),
        allowNull: false,
        defaultValue: 'active',
      },
      company: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
      city: { type: DataTypes.STRING(100), allowNull: false, defaultValue: '' },
      phone: { type: DataTypes.STRING(30), allowNull: false, defaultValue: '' },
      gender: { type: DataTypes.STRING(20), allowNull: false, defaultValue: '' },
      privacyVersion: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: '',
      },
      termsVersion: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: '',
      },
      consentedAt: { type: timestamp(), allowNull: true },
    },
    { sequelize, modelName: 'User', tableName: 'users' },
  );

  class Session extends Model {}
  Session.init(
    {
      tokenHash: primaryKey(),
      userId: {
        type: DataTypes.STRING(64),
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      expires: { type: DataTypes.BIGINT, allowNull: false },
    },
    {
      sequelize,
      modelName: 'Session',
      tableName: 'sessions',
      indexes: [{ name: 'sessions_expiry', fields: ['expires'] }],
    },
  );

  class Application extends Model {}
  Application.init(
    {
      userId: {
        ...primaryKey(),
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
      },
      kind: {
        type: DataTypes.ENUM('individual', 'company'),
        allowNull: false,
      },
      fullName: { type: DataTypes.STRING(100), allowNull: false },
      company: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
      registrationNumber: {
        type: DataTypes.STRING(64),
        allowNull: false,
        defaultValue: '',
      },
      referenceUrl: { type: DataTypes.STRING(300), allowNull: false },
      purpose: { type: DataTypes.TEXT, allowNull: false },
      status: {
        type: DataTypes.ENUM('pending', 'approved', 'rejected'),
        allowNull: false,
      },
      reviewNote: {
        type: DataTypes.STRING(400),
        allowNull: false,
        defaultValue: '',
      },
      reviewerId: {
        type: DataTypes.STRING(64),
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      submittedAt: { type: timestamp(), allowNull: false },
      reviewedAt: { type: timestamp(), allowNull: true },
    },
    { sequelize, modelName: 'Application', tableName: 'applications' },
  );

  class Survey extends Model {}
  Survey.init(
    {
      id: primaryKey(),
      ownerId: {
        type: DataTypes.STRING(64),
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      title: { type: DataTypes.STRING(90), allowNull: false },
      description: { type: DataTypes.STRING(600), allowNull: false },
      category: { type: DataTypes.STRING(40), allowNull: false },
      publisher: { type: DataTypes.STRING(120), allowNull: false },
      points: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: { min: 1, max: 10000 },
      },
      questions: { type: DataTypes.JSON, allowNull: false },
      fields: { type: DataTypes.JSON, allowNull: false },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      createdAt: { type: timestamp(), allowNull: false },
    },
    {
      sequelize,
      modelName: 'Survey',
      tableName: 'surveys',
      indexes: [
        {
          name: 'surveys_owner',
          fields: ['ownerId', { name: 'createdAt', order: 'DESC' }],
        },
        {
          name: 'surveys_catalog',
          fields: ['active', { name: 'createdAt', order: 'DESC' }],
        },
      ],
    },
  );

  class Response extends Model {}
  Response.init(
    {
      id: primaryKey(),
      surveyId: {
        type: DataTypes.STRING(64),
        allowNull: false,
        references: { model: 'surveys', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      userId: {
        type: DataTypes.STRING(64),
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      answers: { type: DataTypes.JSON, allowNull: false },
      profile: { type: DataTypes.JSON, allowNull: false },
      points: { type: DataTypes.INTEGER, allowNull: false },
      createdAt: { type: timestamp(), allowNull: false },
    },
    {
      sequelize,
      modelName: 'Response',
      tableName: 'responses',
      indexes: [
        {
          name: 'responses_survey_user',
          unique: true,
          fields: ['surveyId', 'userId'],
        },
        {
          name: 'responses_activity',
          fields: ['userId', { name: 'createdAt', order: 'DESC' }],
        },
      ],
    },
  );

  class Reward extends Model {}
  Reward.init(
    {
      id: primaryKey(),
      title: { type: DataTypes.STRING(100), allowNull: false },
      description: { type: DataTypes.STRING(600), allowNull: false },
      category: { type: DataTypes.STRING(40), allowNull: false },
      pointsCost: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: { min: 1, max: 1000000 },
      },
      stock: { type: DataTypes.INTEGER, allowNull: true },
      imageUrl: {
        type: DataTypes.STRING(500),
        allowNull: false,
        defaultValue: '',
      },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      createdAt: { type: timestamp(), allowNull: false },
      updatedAt: { type: timestamp(), allowNull: false },
    },
    {
      sequelize,
      modelName: 'Reward',
      tableName: 'rewards',
      indexes: [{ name: 'rewards_catalog', fields: ['active', 'pointsCost'] }],
    },
  );

  class RewardRule extends Model {}
  RewardRule.init(
    {
      id: primaryKey(),
      title: { type: DataTypes.STRING(100), allowNull: false },
      description: { type: DataTypes.STRING(600), allowNull: false },
      ruleType: {
        type: DataTypes.ENUM(
          'min_points',
          'min_surveys',
          'max_redemptions_per_day',
          'max_redemptions_per_reward',
          'cooldown_hours',
          'general',
        ),
        allowNull: false,
        defaultValue: 'general',
      },
      threshold: { type: DataTypes.INTEGER, allowNull: true },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      createdAt: { type: timestamp(), allowNull: false },
      updatedAt: { type: timestamp(), allowNull: false },
    },
    {
      sequelize,
      modelName: 'RewardRule',
      tableName: 'reward_rules',
      indexes: [
        { name: 'reward_rules_order', fields: ['active', 'sortOrder'] },
      ],
    },
  );

  class RewardRedemption extends Model {}
  RewardRedemption.init(
    {
      id: primaryKey(),
      userId: {
        type: DataTypes.STRING(64),
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      rewardId: {
        type: DataTypes.STRING(64),
        allowNull: true,
        references: { model: 'rewards', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      rewardTitle: { type: DataTypes.STRING(100), allowNull: false },
      rewardCategory: { type: DataTypes.STRING(40), allowNull: false },
      pointsSpent: { type: DataTypes.INTEGER, allowNull: false },
      note: {
        type: DataTypes.STRING(300),
        allowNull: false,
        defaultValue: '',
      },
      status: {
        type: DataTypes.ENUM('pending', 'fulfilled', 'rejected'),
        allowNull: false,
        defaultValue: 'pending',
      },
      adminNote: {
        type: DataTypes.STRING(400),
        allowNull: false,
        defaultValue: '',
      },
      createdAt: { type: timestamp(), allowNull: false },
      updatedAt: { type: timestamp(), allowNull: false },
    },
    {
      sequelize,
      modelName: 'RewardRedemption',
      tableName: 'reward_redemptions',
      indexes: [
        {
          name: 'redemptions_user',
          fields: ['userId', { name: 'createdAt', order: 'DESC' }],
        },
        { name: 'redemptions_reward', fields: ['rewardId'] },
        {
          name: 'redemptions_status',
          fields: ['status', { name: 'createdAt', order: 'DESC' }],
        },
      ],
    },
  );

  class ActivityLog extends Model {}
  ActivityLog.init(
    {
      id: primaryKey(),
      actorId: {
        type: DataTypes.STRING(64),
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      actorName: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
      actorEmail: {
        type: DataTypes.STRING(254),
        allowNull: false,
        defaultValue: '',
      },
      actorRole: {
        type: DataTypes.ENUM('respondent', 'individual', 'company', 'anonymous'),
        allowNull: false,
        defaultValue: 'anonymous',
      },
      actorType: {
        type: DataTypes.ENUM('admin', 'user', 'anonymous'),
        allowNull: false,
        defaultValue: 'anonymous',
      },
      method: { type: DataTypes.STRING(10), allowNull: false },
      path: { type: DataTypes.STRING(255), allowNull: false },
      action: { type: DataTypes.STRING(80), allowNull: false },
      category: {
        type: DataTypes.ENUM(
          'auth',
          'account',
          'survey',
          'studio',
          'application',
          'reward',
          'redemption',
          'upload',
          'other',
        ),
        allowNull: false,
        defaultValue: 'other',
      },
      summary: { type: DataTypes.STRING(240), allowNull: false },
      resourceType: {
        type: DataTypes.STRING(40),
        allowNull: false,
        defaultValue: '',
      },
      resourceId: {
        type: DataTypes.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
      statusCode: { type: DataTypes.INTEGER, allowNull: false },
      outcome: {
        type: DataTypes.ENUM('success', 'client_error', 'server_error'),
        allowNull: false,
      },
      durationMs: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      ipAddress: {
        type: DataTypes.STRING(64),
        allowNull: false,
        defaultValue: '',
      },
      userAgent: {
        type: DataTypes.STRING(300),
        allowNull: false,
        defaultValue: '',
      },
      details: { type: DataTypes.JSON, allowNull: true },
      createdAt: { type: timestamp(), allowNull: false },
    },
    {
      sequelize,
      modelName: 'ActivityLog',
      tableName: 'activity_logs',
      indexes: [
        {
          name: 'activity_logs_created',
          fields: [{ name: 'createdAt', order: 'DESC' }],
        },
        {
          name: 'activity_logs_actor_type',
          fields: ['actorType', { name: 'createdAt', order: 'DESC' }],
        },
        {
          name: 'activity_logs_category',
          fields: ['category', { name: 'createdAt', order: 'DESC' }],
        },
        {
          name: 'activity_logs_actor_id',
          fields: ['actorId', { name: 'createdAt', order: 'DESC' }],
        },
        {
          name: 'activity_logs_outcome',
          fields: ['outcome', { name: 'createdAt', order: 'DESC' }],
        },
      ],
    },
  );

  Application.belongsTo(User, {
    foreignKey: 'userId',
    as: 'applicant',
    constraints: false,
  });
  Response.belongsTo(Survey, {
    foreignKey: 'surveyId',
    as: 'survey',
    constraints: false,
  });
  Survey.hasMany(Response, {
    foreignKey: 'surveyId',
    as: 'responses',
    constraints: false,
  });
  RewardRedemption.belongsTo(User, {
    foreignKey: 'userId',
    as: 'user',
    constraints: false,
  });
  RewardRedemption.belongsTo(Reward, {
    foreignKey: 'rewardId',
    as: 'reward',
    constraints: false,
  });
  Reward.hasMany(RewardRedemption, {
    foreignKey: 'rewardId',
    as: 'redemptions',
    constraints: false,
  });

  class RbacRole extends Model {}
  RbacRole.init(
    {
      id: {
        type: DataTypes.STRING(40),
        primaryKey: true,
        allowNull: false,
      },
      label: { type: DataTypes.STRING(80), allowNull: false },
      description: {
        type: DataTypes.STRING(400),
        allowNull: false,
        defaultValue: '',
      },
      level: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
      permissions: { type: DataTypes.JSON, allowNull: false },
      isSystem: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      createdAt: { type: timestamp(), allowNull: false },
      updatedAt: { type: timestamp(), allowNull: false },
    },
    { sequelize, modelName: 'RbacRole', tableName: 'rbac_roles' },
  );

  return {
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
  };
}
