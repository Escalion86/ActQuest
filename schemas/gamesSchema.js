import { Schema } from 'mongoose'
import { DEFAULT_TASK_THEME, normalizeTaskTheme } from '@helpers/taskThemes'
import normalizeIdForStorage from '@helpers/normalizeIdForStorage'
import gamesTeamsSchema from './gamesTeamsSchema'
import teamsSchema from './teamsSchema'
import teamsUsersSchema from './teamsUsersSchema'

const { normalizeIdsForStorage } = normalizeIdForStorage

const TeamsSchema = new Schema(teamsSchema)
const GamesTeamsSchema = new Schema(gamesTeamsSchema)
const TeamsUsersSchema = new Schema(teamsUsersSchema)

const StoryMediaSchema = new Schema(
  {
    id: { type: String, trim: true },
    type: {
      type: String,
      enum: ['image', 'audio', 'video'],
      default: 'image',
    },
    url: { type: String, trim: true, default: '' },
    mime: { type: String, trim: true, default: '' },
    size: { type: Number, default: 0 },
    duration: { type: Number, default: 0 },
    path: { type: String, trim: true, default: '' },
    title: { type: String, trim: true, default: '' },
  },
  { _id: false },
)

const StoryCoordinatesSchema = new Schema(
  {
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    radius: { type: Number, default: null },
  },
  { _id: false },
)

const StoryItemSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    title: { type: String, trim: true, default: '' },
    image: { type: String, trim: true, default: '' },
    descriptionRich: { type: String, default: '' },
    media: { type: [StoryMediaSchema], default: [] },
    position: {
      type: {
        x: { type: Number, default: 0 },
        y: { type: Number, default: 0 },
      },
      default: () => ({}),
    },
    consumableOnUse: { type: Boolean, default: false },
    hiddenUntilObtained: { type: Boolean, default: true },
  },
  { _id: false },
)

const StoryEndingSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    title: { type: String, trim: true, default: '' },
    type: {
      type: String,
      enum: ['success', 'failed', 'neutral', 'secret'],
      default: 'success',
    },
    manualOnly: { type: Boolean, default: false },
    descriptionRich: { type: String, default: '' },
    media: { type: [StoryMediaSchema], default: [] },
    position: {
      type: {
        x: { type: Number, default: 0 },
        y: { type: Number, default: 0 },
      },
      default: () => ({}),
    },
    conditions: {
      type: {
        minScore: { type: Number, default: null },
        requiredItemIds: { type: [String], default: [] },
        requiredCompletedNodeIds: { type: [String], default: [] },
      },
      default: {},
    },
  },
  { _id: false },
)

const StoryNodeSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    title: { type: String, trim: true, default: '' },
    descriptionRich: { type: String, default: '' },
    media: { type: [StoryMediaSchema], default: [] },
    coordinates: {
      type: StoryCoordinatesSchema,
      default: () => ({}),
    },
    position: {
      type: {
        x: { type: Number, default: 0 },
        y: { type: Number, default: 0 },
      },
      default: () => ({}),
    },
    visibility: {
      type: {
        startVisible: { type: Boolean, default: false },
        requiredNodeIds: { type: [String], default: [] },
        requiredItemIds: { type: [String], default: [] },
        requiredInputMode: {
          type: String,
          enum: ['all', 'any', 'count'],
          default: 'all',
        },
        requiredInputCount: { type: Number, default: 1 },
        hiddenUntilUnlocked: { type: Boolean, default: true },
      },
      default: () => ({}),
    },
    scoring: {
      type: {
        scoreForComplete: { type: Number, default: 0 },
      },
      default: () => ({}),
    },
    agentUserIds: {
      type: [String],
      default: [],
      set: normalizeIdsForStorage,
    },
    clues: {
      type: [
        {
          id: { type: String, trim: true, required: true },
          title: { type: String, trim: true, default: '' },
          contentRich: { type: String, default: '' },
          media: { type: [StoryMediaSchema], default: [] },
          scorePenalty: { type: Number, default: 0 },
        },
      ],
      default: [],
    },
    codes: {
      type: [
        {
          id: { type: String, trim: true, required: true },
          code: { type: String, trim: true, default: '' },
          type: {
            type: String,
            enum: ['complete', 'bonus', 'effect'],
            default: 'complete',
          },
          scoreBonus: { type: Number, default: 0 },
          scorePenalty: { type: Number, default: 0 },
          requiredItemIds: { type: [String], default: [] },
          grantsItemIds: { type: [String], default: [] },
          consumesItemIds: { type: [String], default: [] },
          unlocksNodeIds: { type: [String], default: [] },
          completesNode: { type: Boolean, default: true },
          repeatable: { type: Boolean, default: false },
          endingId: { type: String, trim: true, default: null },
          resultMessageRich: { type: String, default: '' },
        },
      ],
      default: [],
    },
    actions: {
      type: [
        {
          id: { type: String, trim: true, required: true },
          label: { type: String, trim: true, default: '' },
          descriptionRich: { type: String, default: '' },
          requiredItemIds: { type: [String], default: [] },
          grantsItemIds: { type: [String], default: [] },
          consumesItemIds: { type: [String], default: [] },
          unlocksNodeIds: { type: [String], default: [] },
          scoreBonus: { type: Number, default: 0 },
          scorePenalty: { type: Number, default: 0 },
          completesNode: { type: Boolean, default: false },
          repeatable: { type: Boolean, default: false },
          endingId: { type: String, trim: true, default: null },
          resultMessageRich: { type: String, default: '' },
        },
      ],
      default: [],
    },
  },
  { _id: false },
)

const StoryEdgeSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    fromNodeId: { type: String, trim: true, default: null },
    fromItemId: { type: String, trim: true, default: null },
    toNodeId: { type: String, trim: true, required: true },
    type: {
      type: String,
      enum: [
        'required_node',
        'required_item',
        'unlock',
        'requires_item',
        'ending',
      ],
      default: 'required_node',
    },
    itemId: { type: String, trim: true, default: null },
    actionId: { type: String, trim: true, default: null },
    codeId: { type: String, trim: true, default: null },
  },
  { _id: false },
)

const StoryInvestigationCharacterSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    title: { type: String, trim: true, default: '' },
    subtitle: { type: String, trim: true, default: '' },
    descriptionRich: { type: String, default: '' },
    image: { type: String, trim: true, default: '' },
    media: { type: [StoryMediaSchema], default: [] },
    startVisible: { type: Boolean, default: false },
    hiddenUntilUnlocked: { type: Boolean, default: true },
    defaultNodeId: { type: String, trim: true, default: null },
    position: {
      type: {
        x: { type: Number, default: 0 },
        y: { type: Number, default: 0 },
      },
      default: () => ({}),
    },
  },
  { _id: false },
)

const StoryInvestigationTopicSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    title: { type: String, trim: true, default: '' },
    descriptionRich: { type: String, default: '' },
    icon: { type: String, trim: true, default: '' },
    startVisible: { type: Boolean, default: false },
    hiddenUntilUnlocked: { type: Boolean, default: true },
    position: {
      type: {
        x: { type: Number, default: 0 },
        y: { type: Number, default: 0 },
      },
      default: () => ({}),
    },
  },
  { _id: false },
)

const StoryInvestigationEvidenceSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    title: { type: String, trim: true, default: '' },
    descriptionRich: { type: String, default: '' },
    media: { type: [StoryMediaSchema], default: [] },
    tags: { type: [String], default: [] },
    weight: { type: Number, default: 0 },
    isKey: { type: Boolean, default: false },
    hiddenUntilDiscovered: { type: Boolean, default: true },
  },
  { _id: false },
)

const StoryInvestigationInteractionSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    kind: {
      type: String,
      enum: ['question', 'examine', 'analysis', 'system'],
      default: 'question',
    },
    locationId: { type: String, trim: true, required: true },
    characterId: { type: String, trim: true, default: null },
    topicId: { type: String, trim: true, default: null },
    label: { type: String, trim: true, default: '' },
    promptRich: { type: String, default: '' },
    responseRich: { type: String, default: '' },
    media: { type: [StoryMediaSchema], default: [] },
    timeCostMinutes: { type: Number, default: 10, min: 0 },
    repeatable: { type: Boolean, default: false },
    reapplyEffects: { type: Boolean, default: false },
    conditions: {
      type: {
        requiredItemIds: { type: [String], default: [] },
        requiredEvidenceIds: { type: [String], default: [] },
        requiredTopicIds: { type: [String], default: [] },
        requiredCharacterIds: { type: [String], default: [] },
        requiredInteractionIds: { type: [String], default: [] },
        requiredFlagIds: { type: [String], default: [] },
        minElapsedMinutes: { type: Number, default: null },
        maxElapsedMinutes: { type: Number, default: null },
      },
      default: () => ({}),
    },
    effects: {
      type: {
        grantsItemIds: { type: [String], default: [] },
        consumesItemIds: { type: [String], default: [] },
        grantsEvidenceIds: { type: [String], default: [] },
        unlocksNodeIds: { type: [String], default: [] },
        unlocksCharacterIds: { type: [String], default: [] },
        unlocksTopicIds: { type: [String], default: [] },
        setsFlagIds: { type: [String], default: [] },
        scoreBonus: { type: Number, default: 0 },
        scorePenalty: { type: Number, default: 0 },
        endingId: { type: String, trim: true, default: null },
      },
      default: () => ({}),
    },
    journal: {
      type: {
        title: { type: String, trim: true, default: '' },
        summaryRich: { type: String, default: '' },
        kind: {
          type: String,
          enum: ['testimony', 'evidence', 'observation', 'system'],
          default: 'observation',
        },
      },
      default: () => ({}),
    },
  },
  { _id: false },
)

const StoryInvestigationOutcomeSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    priority: { type: Number, default: 0 },
    endingId: { type: String, trim: true, required: true },
    conditions: {
      type: {
        culprit: {
          type: String,
          enum: ['any', 'correct', 'incorrect'],
          default: 'any',
        },
        motive: {
          type: String,
          enum: ['any', 'correct', 'incorrect'],
          default: 'any',
        },
        minSelectedEvidence: { type: Number, default: 0, min: 0 },
        minKeyEvidence: { type: Number, default: 0, min: 0 },
        requiredEvidenceIds: { type: [String], default: [] },
        requiredEvidenceTags: { type: [String], default: [] },
        maxElapsedMinutes: { type: Number, default: null },
        maxUsedClues: { type: Number, default: null },
      },
      default: () => ({}),
    },
  },
  { _id: false },
)

const StoryInvestigationAccusationSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    requiredNodeId: { type: String, trim: true, default: null },
    unlockTopicId: { type: String, trim: true, default: null },
    availability: {
      type: {
        minKeyEvidence: { type: Number, default: 0, min: 0 },
        requiredEvidenceIds: { type: [String], default: [] },
        requiredInteractionIds: { type: [String], default: [] },
      },
      default: () => ({}),
    },
    culpritCharacterIds: { type: [String], default: [] },
    motives: {
      type: [
        {
          id: { type: String, trim: true, required: true },
          title: { type: String, trim: true, default: '' },
        },
      ],
      default: [],
    },
    minSelectableEvidence: { type: Number, default: 0, min: 0 },
    maxSelectableEvidence: { type: Number, default: 5, min: 0 },
    correctCulpritId: { type: String, trim: true, default: null },
    correctMotiveId: { type: String, trim: true, default: null },
    outcomes: { type: [StoryInvestigationOutcomeSchema], default: [] },
    fallbackEndingId: { type: String, trim: true, default: null },
    timeoutEndingId: { type: String, trim: true, default: null },
  },
  { _id: false },
)

const PrequelMediaSchema = new Schema(
  {
    id: { type: String, trim: true },
    type: {
      type: String,
      enum: ['image', 'audio', 'video'],
      default: 'image',
    },
    url: { type: String, trim: true, default: '' },
    mime: { type: String, trim: true, default: '' },
    size: { type: Number, default: 0 },
    duration: { type: Number, default: 0 },
    path: { type: String, trim: true, default: '' },
    title: { type: String, trim: true, default: '' },
  },
  { _id: false },
)

const PrequelStoryEffectSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    type: {
      type: String,
      enum: ['grant_item', 'unlock_node', 'set_flag', 'score_modifier'],
      default: 'grant_item',
    },
    itemId: { type: String, trim: true, default: '' },
    nodeId: { type: String, trim: true, default: '' },
    flagKey: { type: String, trim: true, default: '' },
    flagValue: { type: Boolean, default: true },
    value: { type: Number, default: 0 },
    label: { type: String, trim: true, default: '' },
  },
  { _id: false },
)

const PrequelCodeSchema = new Schema(
  {
    id: { type: String, trim: true },
    code: { type: String, trim: true, default: '' },
    value: { type: Number, default: 0 },
    description: { type: String, trim: true, default: '' },
    image: { type: String, trim: true, default: '' },
    storyEffects: {
      type: [PrequelStoryEffectSchema],
      default: [],
    },
  },
  { _id: false },
)

const PrequelCompletionBonusSchema = new Schema(
  {
    value: { type: Number, default: 0 },
    description: { type: String, trim: true, default: '' },
    storyEffects: { type: [PrequelStoryEffectSchema], default: [] },
  },
  { _id: false },
)

const PrequelConfigSchema = new Schema(
  {
    id: { type: String, trim: true, required: true },
    title: { type: String, trim: true, default: '' },
    enabled: { type: Boolean, default: false },
    openAt: { type: Date, default: null },
    description: { type: String, default: '', trim: true },
    descriptionRich: { type: String, default: '' },
    descriptionMedia: { type: [PrequelMediaSchema], default: [] },
    mode: {
      type: String,
      enum: ['single_hit', 'multi_hit'],
      default: 'multi_hit',
    },
    mainCodes: { type: [PrequelCodeSchema], default: [] },
    requiredMainCodesCount: { type: Number, default: null, min: 1 },
    completionBonus: {
      type: PrequelCompletionBonusSchema,
      default: () => ({}),
    },
    bonusCodes: { type: [PrequelCodeSchema], default: [] },
    penaltyCodes: { type: [PrequelCodeSchema], default: [] },
    wrongAttemptsLimit: { type: Number, default: null },
    wrongAttemptsPenalty: { type: Number, default: 0 },
    wrongAttemptsStoryEffects: {
      type: [PrequelStoryEffectSchema],
      default: [],
    },
  },
  { _id: false },
)

const gamesSchema = {
  gameCodes: {
    bonusCodes: {
      type: [{
        _id: false,
        key: { type: String, trim: true, required: true },
        code: { type: String, trim: true, required: true },
        bonus: { type: Number, min: 0, required: true },
        description: { type: String, trim: true, default: '' },
      }],
      default: [],
    },
    penaltyCodes: {
      type: [{
        _id: false,
        key: { type: String, trim: true, required: true },
        code: { type: String, trim: true, required: true },
        penalty: { type: Number, min: 0, required: true },
        description: { type: String, trim: true, default: '' },
      }],
      default: [],
    },
  },
  classicItemsAndVariantsEnabled: { type: Boolean, default: undefined },
  classicItems: {
    type: [{ id: String, title: String, description: String, image: String, kind: { type: String, enum: ['unique', 'stackable'] }, effect: { type: Schema.Types.Mixed, default: null } }],
    default: [],
  },
  classicTriggers: {
    type: [{
      _id: false,
      id: String,
      title: String,
      source: { type: String, enum: ['code', 'item_granted', 'item_used'] },
      code: String,
      itemId: String,
    }],
    default: [],
  },
  name: {
    type: String,
    required: [true, 'Введите название игры'],
    default: '',
    trim: true,
  },
  description: {
    type: String,
    default: '',
    trim: true,
  },
  descriptionRich: {
    type: String,
    default: '',
  },
  descriptionMedia: {
    type: [
      {
        id: { type: String, trim: true },
        type: {
          type: String,
          enum: ['image', 'audio', 'video'],
          default: 'image',
        },
        url: { type: String, trim: true, default: '' },
        mime: { type: String, trim: true, default: '' },
        size: { type: Number, default: 0 },
        duration: { type: Number, default: 0 },
        path: { type: String, trim: true, default: '' },
        title: { type: String, trim: true, default: '' },
      },
    ],
    default: [],
  },
  prestartDescriptionRich: { type: String, default: '' },
  prequel: {
    type: {
      enabled: { type: Boolean, default: false },
      openAt: { type: Date, default: null },
      description: { type: String, default: '', trim: true },
      descriptionRich: { type: String, default: '' },
      descriptionMedia: {
        type: [PrequelMediaSchema],
        default: [],
      },
      mode: {
        type: String,
        enum: ['single_hit', 'multi_hit'],
        default: 'multi_hit',
      },
      bonusCodes: {
        type: [PrequelCodeSchema],
        default: [],
      },
      penaltyCodes: {
        type: [PrequelCodeSchema],
        default: [],
      },
      wrongAttemptsLimit: {
        type: Number,
        default: null,
      },
      wrongAttemptsPenalty: {
        type: Number,
        default: 0,
      },
      wrongAttemptsStoryEffects: {
        type: [PrequelStoryEffectSchema],
        default: [],
      },
    },
    default: () => ({}),
  },
  prequels: {
    type: [PrequelConfigSchema],
    default: [],
  },
  dateStart: {
    type: Date,
    default: null,
  },
  // Плановое окончание игры: по нему строится обратный отсчёт на экране команды.
  // Игру не запускает и не останавливает — фактическая остановка пишется в dateEndFact.
  dateEnd: {
    type: Date,
    default: null,
  },
  dateStartFact: {
    type: Date,
    default: null,
  },
  dateEndFact: {
    type: Date,
    default: null,
  },
  location: {
    type: String,
    default: null,
    trim: true,
  },
  seasonId: {
    type: String,
    default: null,
    trim: true,
    set: normalizeIdForStorage,
  },
  seasonName: {
    type: String,
    default: null,
    trim: true,
  },
  stageId: { type: Schema.Types.ObjectId, default: null, index: true },
  image: {
    type: String,
    default: null,
  },
  taskTheme: { type: String, default: DEFAULT_TASK_THEME, set: normalizeTaskTheme },
  useCustomTaskPublicTitles: {
    type: Boolean,
    default: false,
  },
  tasks: {
    type: [
      {
        type: { type: String, enum: ['technical'] },
        variantConfig: { type: Schema.Types.Mixed, default: null },
        taskDuration: { type: Number, default: null },
        clueIntervals: { type: [Number], default: null },
        allowIncompleteClues: { type: Boolean, default: false },
        stageKey: { type: String, default: '' },
        variants: { type: [Schema.Types.Mixed], default: [] },
        itemRewards: { type: Schema.Types.Mixed, default: null },
        outcomeRewards: { type: Schema.Types.Mixed, default: null },
        publicTitle: {
          type: String,
          default: '',
          trim: true,
        },
        title: {
          type: String,
          default: '',
          trim: true,
        },
        task: {
          type: String,
          default: '',
          trim: true,
        },
        howToSolve: {
          type: String,
          default: '',
          trim: true,
        },
        taskRich: {
          type: String,
          default: '',
        },
        triggerBlocks: {
          type: [{ _id: false, id: String, triggerId: String, contentRich: String }],
          default: [],
        },
        taskMedia: {
          type: [
            {
              id: { type: String, trim: true },
              type: {
                type: String,
                enum: ['image', 'audio', 'video'],
                default: 'image',
              },
              url: { type: String, trim: true, default: '' },
              mime: { type: String, trim: true, default: '' },
              size: { type: Number, default: 0 },
              duration: { type: Number, default: 0 },
              path: { type: String, trim: true, default: '' },
              title: { type: String, trim: true, default: '' },
            },
          ],
          default: [],
        },
        taskBonusForComplite: {
          type: Number,
          default: 0,
        },
        clues: [
          {
            clue: {
              type: String,
              default: '',
              trim: true,
            },
            clueRich: {
              type: String,
              default: '',
            },
            images: {
              type: [String],
              default: [],
            },
          },
        ],
        subTasks: {
          type: [
            {
              name: { type: String, trim: true },
              task: { type: String, trim: true },
              bonus: Number,
            },
          ],
          default: [],
        },
        images: {
          type: [String],
          default: [],
        },
        codes: {
          type: [{ type: String, trim: true }],
          default: [],
        },
        codePhotos: {
          type: [{ type: String, trim: true }],
          default: [],
        },
        coordinates: {
          latitude: Number, // Широта
          longitude: Number, // Долгота
          radius: Number,
        },
        penaltyCodes: {
          type: [
            {
              code: { type: String, trim: true },
              penalty: Number,
              description: { type: String, trim: true },
              image: { type: String, trim: true, default: '' },
            },
          ],
          default: [],
        },
        bonusCodes: {
          type: [
            {
              code: { type: String, trim: true },
              bonus: Number,
              description: { type: String, trim: true },
              image: { type: String, trim: true, default: '' },
            },
          ],
          default: [],
        },
        numCodesToCompliteTask: {
          type: Number,
          default: null,
          min: [1, 'Количество кодов для выполнения должно быть не меньше 1'],
          validate: {
            validator: (value) => value === null || Number.isInteger(value),
            message: 'Количество кодов для выполнения должно быть целым числом',
          },
        },
        postMessage: {
          type: String,
          default: '',
          trim: true,
        },
        postMessageRich: {
          type: String,
          default: '',
        },
        postMessageMedia: {
          type: [
            {
              id: { type: String, trim: true },
              type: {
                type: String,
                enum: ['image', 'audio', 'video'],
                default: 'image',
              },
              url: { type: String, trim: true, default: '' },
              mime: { type: String, trim: true, default: '' },
              size: { type: Number, default: 0 },
              duration: { type: Number, default: 0 },
              path: { type: String, trim: true, default: '' },
              title: { type: String, trim: true, default: '' },
            },
          ],
          default: [],
        },
        canceled: {
          type: Boolean,
          default: false,
        },
        isBonusTask: {
          type: Boolean,
          default: false,
        },
        agentUserIds: {
          type: [String],
          default: [],
          set: normalizeIdsForStorage,
        },
      },
    ],
    default: [],
  },
  // Служебные квитанции атомарного копирования; не входят в клиентский черновик.
  taskCopyOperations: { type: [Schema.Types.Mixed], default: undefined, select: false },
  taskDistributionMode: {
    type: String,
    enum: ['linear', 'random'],
    default: 'linear',
  },
  taskDistributionTemplate: {
    type: [[Number]],
    default: [],
  },
  type: {
    type: String,
    default: 'classic',
  },
  storyConfig: {
    type: {
      experienceMode: {
        type: String,
        enum: ['quest', 'investigation'],
        default: 'quest',
      },
      nodeLabel: { type: String, trim: true, default: 'Локация' },
      startMode: {
        type: String,
        enum: ['common', 'individual'],
        default: 'common',
      },
      hideTotalNodes: { type: Boolean, default: true },
      hideTotalItems: { type: Boolean, default: true },
      showInventory: { type: Boolean, default: true },
      showScoreToTeam: { type: Boolean, default: false },
      showFinalHistoryToTeam: { type: Boolean, default: false },
      investigation: {
        type: {
          startNodeId: { type: String, trim: true, default: null },
          startClockMinutes: { type: Number, default: 0, min: 0 },
          deadlineMinutes: { type: Number, default: null, min: 0 },
          defaultTravelTimeMinutes: { type: Number, default: 10, min: 0 },
          defaultInteractionTimeMinutes: { type: Number, default: 10, min: 0 },
          accusationTimeMinutes: { type: Number, default: 10, min: 0 },
          allowFreeReplay: { type: Boolean, default: true },
          showClockToTeam: { type: Boolean, default: true },
          showEvidenceToTeam: { type: Boolean, default: true },
          autoFailOnDeadline: { type: Boolean, default: true },
          revealSolutionAfterFinish: { type: Boolean, default: false },
        },
        default: () => ({}),
      },
    },
    default: () => ({}),
  },
  storyItems: {
    type: [StoryItemSchema],
    default: [],
  },
  storyNodes: {
    type: [StoryNodeSchema],
    default: [],
  },
  storyEdges: {
    type: [StoryEdgeSchema],
    default: [],
  },
  storyEndings: {
    type: [StoryEndingSchema],
    default: [],
  },
  storyCharacters: {
    type: [StoryInvestigationCharacterSchema],
    default: [],
  },
  storyTopics: {
    type: [StoryInvestigationTopicSchema],
    default: [],
  },
  storyInteractions: {
    type: [StoryInvestigationInteractionSchema],
    default: [],
  },
  storyEvidence: {
    type: [StoryInvestigationEvidenceSchema],
    default: [],
  },
  storyAccusation: {
    type: StoryInvestigationAccusationSchema,
    default: () => ({}),
  },
  taskDuration: {
    type: Number,
    default: 3600,
  },
  cluesDuration: {
    type: Number,
    default: 1200,
  },
  clueIntervals: { type: [Number], default: null },
  clueEarlyPenalty: {
    type: Number,
    default: 0,
  },
  clueEarlyAccessMode: {
    type: String,
    enum: ['penalty', 'time'],
    default: 'time',
  },
  allowCaptainForceClue: {
    type: Boolean,
    default: true,
  },
  clueEarlyAccessFrom: {
    type: Number,
    min: 1,
    default: 1,
  },
  allowCaptainFailTask: {
    type: Boolean,
    default: true,
  },
  allowCaptainFinishBreak: {
    type: Boolean,
    default: true,
  },
  breakDuration: {
    type: Number,
    default: 0,
  },
  taskFailurePenalty: {
    type: Number,
    default: 0,
  },
  manyCodesPenalty: {
    type: [Number, Number],
    default: 0,
  },
  status: {
    type: String,
    enum: ['active', 'started', 'finished', 'closed', 'canceled'],
    default: 'active',
  },
  gameProcessLock: {
    type: {
      token: { type: String, default: null },
      acquiredAt: { type: Date, default: null },
      expiresAt: { type: Date, default: null },
    },
    default: null,
  },
  isRated: {
    type: Boolean,
    default: true,
  },
  hidden: {
    type: Boolean,
    default: true,
  },
  isPrivate: {
    type: Boolean,
    default: false,
  },
  orderType: {
    type: String,
    enum: ['public', 'private', 'corporate'],
    default: 'public',
  },
  sourceOrderId: {
    type: String,
    default: null,
    trim: true,
    set: normalizeIdForStorage,
  },
  clientName: {
    type: String,
    default: '',
    trim: true,
  },
  clientContact: {
    type: String,
    default: '',
    trim: true,
  },
  expectedParticipantsCount: {
    type: Number,
    default: null,
  },
  creatorUserId: {
    type: String,
    required: false,
    default: null,
    trim: true,
    set: normalizeIdForStorage,
  },
  creatorTelegramId: {
    type: Number,
    required: false,
    default: null,
  },
  individualStart: {
    type: Boolean,
    default: false,
  },
  participationMode: {
    type: String,
    enum: ['team', 'player'],
    default: 'team',
  },
  startingPlace: {
    type: String,
    default: '',
    trim: true,
  },
  finishingPlace: {
    type: String,
    default: '',
    trim: true,
  },
  showFinishingPlace: {
    type: Boolean,
    default: false,
  },
  result: {
    type: {
      text: String,
      teams: [TeamsSchema],
      gameTeams: [GamesTeamsSchema],
      teamsUsers: [TeamsUsersSchema],
      teamsPlaces: Map,
      computed: Schema.Types.Mixed,
    },
    default: null,
  },
  showResultAudience: {
    type: String,
    enum: ['all', 'participants'],
    default: 'all',
  },
  hideResult: {
    type: Boolean,
    default: false,
  },
  maxTeams: {
    type: Number,
    default: null,
    validate: { validator: (value) => value === null || (Number.isSafeInteger(value) && value > 0), message: 'Лимит команд должен быть положительным целым числом' },
  },
  registrationLock: { type: Schema.Types.Mixed, default: null, select: false },
  registrationOpen: {
    type: Boolean,
    default: true,
  },
  registeredTeamsVisibility: {
    type: String,
    enum: ['list', 'count', 'hidden'],
    default: 'list',
  },
  allowJoinAfterStart: {
    type: Boolean,
    default: false,
  },
  recordsVisibility: {
    type: String,
    enum: ['disabled', 'participants', 'public'],
    default: 'disabled',
  },
  recordsShowNames: {
    type: Boolean,
    default: true,
  },
  maxTeamPlayers: {
    type: Number,
    default: null,
    min: 1,
  },
  paymentMode: {
    type: String,
    enum: ['team', 'participant'],
    default: 'team',
  },
  prices: {
    type: [{ id: String, name: { type: String, trim: true }, price: Number }],
    default: [],
  },
  finances: {
    type: [
      {
        id: { type: String, trim: true },
        type: { type: String, enum: ['income', 'expense'] },
        sum: { type: Number, default: 0 },
        date: { type: Date, default: null },
        description: { type: String, trim: true, default: '' },
      },
    ],
    default: [],
  },
  showEnterButton: {
    type: Boolean,
    default: false,
  },
  showTasks: {
    type: Boolean,
    default: false,
  },
  showTasksAudience: {
    type: String,
    enum: ['all', 'participants'],
    default: 'all',
  },
  showTasksCountInGame: {
    type: Boolean,
    default: false,
  },
  showCreator: {
    type: Boolean,
    default: true,
  },
  moderators: {
    type: [{ type: Schema.Types.ObjectId, ref: 'Users' }],
    default: [],
  },
  agents: {
    type: [
      {
        userId: {
          type: String,
          required: true,
          trim: true,
          set: normalizeIdForStorage,
        },
        active: {
          type: Boolean,
          default: true,
        },
      },
    ],
    default: [],
  },
  agentNotifications: {
    type: {
      onPreviousTask: { type: Boolean, default: true },
      onCurrentTask: { type: Boolean, default: true },
      onTaskCompleted: { type: Boolean, default: false },
      onAllTeamsPassed: { type: Boolean, default: true },
    },
    default: () => ({
      onPreviousTask: true,
      onCurrentTask: true,
      onTaskCompleted: false,
      onAllTeamsPassed: true,
    }),
  },
}

export default gamesSchema
