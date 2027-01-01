BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[Company] (
    [id] INT NOT NULL IDENTITY(1,1),
    [name] NVARCHAR(1000) NOT NULL,
    [operatorReferenceId] NVARCHAR(1000),
    [contactEmail] NVARCHAR(1000) NOT NULL,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Company_status_df] DEFAULT 'PENDING',
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Company_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL CONSTRAINT [Company_updatedAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Company_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Company_operatorReferenceId_key] UNIQUE NONCLUSTERED ([operatorReferenceId])
);

-- CreateTable
CREATE TABLE [dbo].[User] (
    [id] INT NOT NULL IDENTITY(1,1),
    [email] NVARCHAR(1000) NOT NULL,
    [password] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(1000),
    [phoneNumber] NVARCHAR(1000),
    [avatarUrl] TEXT,
    [locationStr] NVARCHAR(1000),
    [role] NVARCHAR(1000) NOT NULL CONSTRAINT [User_role_df] DEFAULT 'COMPANY_ADMIN',
    [isActivated] BIT NOT NULL CONSTRAINT [User_isActivated_df] DEFAULT 0,
    [activationToken] NVARCHAR(1000),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [User_status_df] DEFAULT 'ACTIVE',
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [User_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [companyId] INT,
    CONSTRAINT [User_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [User_email_key] UNIQUE NONCLUSTERED ([email]),
    CONSTRAINT [User_activationToken_key] UNIQUE NONCLUSTERED ([activationToken])
);

-- CreateTable
CREATE TABLE [dbo].[Location] (
    [id] INT NOT NULL IDENTITY(1,1),
    [locationUid] NVARCHAR(1000),
    [name] NVARCHAR(1000) NOT NULL,
    [address] NVARCHAR(1000) NOT NULL,
    [postcode] NVARCHAR(1000) NOT NULL,
    [latitude] FLOAT(53) NOT NULL,
    [longitude] FLOAT(53) NOT NULL,
    [amenities] NVARCHAR(1000),
    [operatorReferenceId] NVARCHAR(1000),
    [countryCode] NVARCHAR(1000) NOT NULL CONSTRAINT [Location_countryCode_df] DEFAULT 'GB',
    [partyId] NVARCHAR(1000) NOT NULL CONSTRAINT [Location_partyId_df] DEFAULT 'CEV',
    [city] NVARCHAR(1000) NOT NULL CONSTRAINT [Location_city_df] DEFAULT 'Unknown City',
    [state] NVARCHAR(1000),
    [countryISO] NVARCHAR(1000) NOT NULL CONSTRAINT [Location_countryISO_df] DEFAULT 'GBR',
    [operatorData] TEXT,
    [suboperatorData] TEXT,
    [ownerData] TEXT,
    [openingTimesData] TEXT,
    [parkingType] NVARCHAR(1000) CONSTRAINT [Location_parkingType_df] DEFAULT 'UNKNOWN',
    [timeZone] NVARCHAR(1000) CONSTRAINT [Location_timeZone_df] DEFAULT 'Europe/London',
    [directions] TEXT,
    [relatedLocations] TEXT,
    [suboperatorName] NVARCHAR(1000),
    [suboperatorWebsite] NVARCHAR(1000),
    [suboperatorLogoUrl] NVARCHAR(1000),
    [chargingWhenClosed] BIT NOT NULL CONSTRAINT [Location_chargingWhenClosed_df] DEFAULT 0,
    [publishAllowedTo] TEXT,
    [energyMix] TEXT,
    [publish] BIT NOT NULL CONSTRAINT [Location_publish_df] DEFAULT 1,
    [isApproved] BIT NOT NULL CONSTRAINT [Location_isApproved_df] DEFAULT 0,
    [rejectionNote] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Location_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    [companyId] INT NOT NULL,
    CONSTRAINT [Location_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Location_companyId_locationUid_key] UNIQUE NONCLUSTERED ([companyId],[locationUid])
);

-- CreateTable
CREATE TABLE [dbo].[ChargePoint] (
    [id] INT NOT NULL IDENTITY(1,1),
    [hardwareId] NVARCHAR(1000) NOT NULL,
    [evseUid] NVARCHAR(1000),
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [ChargePoint_status_df] DEFAULT 'UNKNOWN',
    [floorLevel] NVARCHAR(1000),
    [physicalReference] NVARCHAR(1000),
    [statusSchedule] TEXT,
    [parkingRestrictions] TEXT,
    [directions] TEXT,
    [capabilities] NVARCHAR(1000) NOT NULL CONSTRAINT [ChargePoint_capabilities_df] DEFAULT 'REMOTE_START_STOP_CAPABLE',
    [evseLatitude] FLOAT(53),
    [evseLongitude] FLOAT(53),
    [evseImages] TEXT,
    [isApproved] BIT NOT NULL CONSTRAINT [ChargePoint_isApproved_df] DEFAULT 0,
    [rejectionNote] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ChargePoint_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    [locationId] INT NOT NULL,
    CONSTRAINT [ChargePoint_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ChargePoint_hardwareId_key] UNIQUE NONCLUSTERED ([hardwareId])
);

-- CreateTable
CREATE TABLE [dbo].[Connector] (
    [id] INT NOT NULL IDENTITY(1,1),
    [connectorUid] NVARCHAR(1000),
    [tariffIdsJson] TEXT,
    [type] NVARCHAR(1000) NOT NULL,
    [maxPowerKw] FLOAT(53) NOT NULL,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Connector_status_df] DEFAULT 'AVAILABLE',
    [standard] NVARCHAR(1000) NOT NULL CONSTRAINT [Connector_standard_df] DEFAULT 'IEC_62196_T2',
    [format] NVARCHAR(1000) NOT NULL CONSTRAINT [Connector_format_df] DEFAULT 'SOCKET',
    [powerType] NVARCHAR(1000) NOT NULL CONSTRAINT [Connector_powerType_df] DEFAULT 'AC_3_PHASE',
    [voltage] INT NOT NULL CONSTRAINT [Connector_voltage_df] DEFAULT 230,
    [amperage] INT NOT NULL CONSTRAINT [Connector_amperage_df] DEFAULT 32,
    [termsAndConditions] TEXT,
    [chargePointId] INT NOT NULL,
    [tariffId] INT,
    CONSTRAINT [Connector_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Tariff] (
    [id] INT NOT NULL IDENTITY(1,1),
    [tariffUid] NVARCHAR(1000),
    [name] NVARCHAR(1000) NOT NULL,
    [pricePerKwh] FLOAT(53) NOT NULL,
    [currency] NVARCHAR(1000) NOT NULL CONSTRAINT [Tariff_currency_df] DEFAULT 'GBP',
    [ocpiTariffData] TEXT,
    [companyId] INT NOT NULL,
    CONSTRAINT [Tariff_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Session] (
    [id] INT NOT NULL IDENTITY(1,1),
    [startTime] DATETIME2 NOT NULL CONSTRAINT [Session_startTime_df] DEFAULT CURRENT_TIMESTAMP,
    [endTime] DATETIME2,
    [kwhConsumed] FLOAT(53) NOT NULL CONSTRAINT [Session_kwhConsumed_df] DEFAULT 0,
    [totalCost] FLOAT(53) NOT NULL CONSTRAINT [Session_totalCost_df] DEFAULT 0,
    [status] NVARCHAR(1000) NOT NULL CONSTRAINT [Session_status_df] DEFAULT 'ACTIVE',
    [connectorId] INT NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Session_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Session_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Media] (
    [id] INT NOT NULL IDENTITY(1,1),
    [url] NVARCHAR(1000) NOT NULL,
    [type] NVARCHAR(1000) NOT NULL,
    [category] NVARCHAR(1000) NOT NULL CONSTRAINT [Media_category_df] DEFAULT 'ENTRANCE',
    [uploadedAt] DATETIME2 NOT NULL CONSTRAINT [Media_uploadedAt_df] DEFAULT CURRENT_TIMESTAMP,
    [locationId] INT,
    [chargePointId] INT,
    CONSTRAINT [Media_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[AuditLog] (
    [id] INT NOT NULL IDENTITY(1,1),
    [action] NVARCHAR(1000) NOT NULL,
    [entity] NVARCHAR(1000) NOT NULL,
    [entityId] INT NOT NULL,
    [details] NVARCHAR(1000) NOT NULL,
    [ipAddress] NVARCHAR(1000),
    [timestamp] DATETIME2 NOT NULL CONSTRAINT [AuditLog_timestamp_df] DEFAULT CURRENT_TIMESTAMP,
    [userId] INT,
    CONSTRAINT [AuditLog_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ApiKey] (
    [id] INT NOT NULL IDENTITY(1,1),
    [key] NVARCHAR(1000) NOT NULL,
    [encryptedKey] TEXT,
    [name] NVARCHAR(1000) NOT NULL,
    [isActive] BIT NOT NULL CONSTRAINT [ApiKey_isActive_df] DEFAULT 1,
    [isMaster] BIT NOT NULL CONSTRAINT [ApiKey_isMaster_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ApiKey_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [companyId] INT NOT NULL,
    CONSTRAINT [ApiKey_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ApiKey_key_key] UNIQUE NONCLUSTERED ([key])
);

-- CreateTable
CREATE TABLE [dbo].[SystemConfig] (
    [id] INT NOT NULL IDENTITY(1,1),
    [globalAlert] BIT NOT NULL CONSTRAINT [SystemConfig_globalAlert_df] DEFAULT 0,
    [alertMessage] VARCHAR(1000) NOT NULL,
    [locationsBlocked] BIT NOT NULL CONSTRAINT [SystemConfig_locationsBlocked_df] DEFAULT 0,
    [tariffsBlocked] BIT NOT NULL CONSTRAINT [SystemConfig_tariffsBlocked_df] DEFAULT 0,
    [portalBlocked] BIT NOT NULL CONSTRAINT [SystemConfig_portalBlocked_df] DEFAULT 0,
    [keysBlocked] BIT NOT NULL CONSTRAINT [SystemConfig_keysBlocked_df] DEFAULT 0,
    [feedRateLimitMax] INT NOT NULL CONSTRAINT [SystemConfig_feedRateLimitMax_df] DEFAULT 100,
    [feedRateLimitWindow] INT NOT NULL CONSTRAINT [SystemConfig_feedRateLimitWindow_df] DEFAULT 300,
    [rateLimitingEnabled] BIT NOT NULL CONSTRAINT [SystemConfig_rateLimitingEnabled_df] DEFAULT 1,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [SystemConfig_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[RequestLog] (
    [id] INT NOT NULL IDENTITY(1,1),
    [ipAddress] NVARCHAR(1000) NOT NULL,
    [endpoint] NVARCHAR(1000) NOT NULL,
    [method] NVARCHAR(1000) NOT NULL,
    [operatorReferenceId] NVARCHAR(1000),
    [statusCode] INT NOT NULL,
    [userAgent] TEXT,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RequestLog_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [RequestLog_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Company_operatorRef_idx] ON [dbo].[Company]([operatorReferenceId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [User_companyId_fkey] ON [dbo].[User]([companyId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Location_companyId_fkey] ON [dbo].[Location]([companyId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Location_isApproved_idx] ON [dbo].[Location]([isApproved]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Location_operatorRef_idx] ON [dbo].[Location]([operatorReferenceId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ChargePoint_locationId_fkey] ON [dbo].[ChargePoint]([locationId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ChargePoint_isApproved_idx] ON [dbo].[ChargePoint]([isApproved]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Connector_chargePointId_fkey] ON [dbo].[Connector]([chargePointId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Connector_tariffId_fkey] ON [dbo].[Connector]([tariffId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Tariff_companyId_tariffUid_idx] ON [dbo].[Tariff]([companyId], [tariffUid]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Tariff_companyId_fkey] ON [dbo].[Tariff]([companyId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Connector_connectorId_fkey] ON [dbo].[Session]([connectorId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Media_locationId_fkey] ON [dbo].[Media]([locationId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Media_chargePointId_fkey] ON [dbo].[Media]([chargePointId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuditLog_userId_fkey] ON [dbo].[AuditLog]([userId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ApiKey_companyId_fkey] ON [dbo].[ApiKey]([companyId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RequestLog_ip_idx] ON [dbo].[RequestLog]([ipAddress]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RequestLog_operatorRef_idx] ON [dbo].[RequestLog]([operatorReferenceId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RequestLog_createdAt_idx] ON [dbo].[RequestLog]([createdAt]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

