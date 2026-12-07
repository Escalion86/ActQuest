import { memo, useMemo } from 'react'
import PropTypes from 'prop-types'

import {
  buildGameTaskCountLabel,
  getVisibleGameTaskCounts,
} from '@helpers/gameTaskCounts'
import GameEditModal from './game-edit/GameEditModal'
import GameTasksEditModal from './game-tasks/GameTasksEditModal'
import GameTeamsModal from './GameTeamsModal'
import GameRegisterModal from './GameRegisterModal'
import GameCreateModal from './GameCreateModal'
import GameDescriptionModal from './GameDescriptionModal'
import GameFinancesModal from './GameFinancesModal'
import GameResultsModal from './GameResultsModal'
import GameTasksViewModal from './GameTasksViewModal'
import GameHistoryModal from './GameHistoryModal'

const GameModals = ({
  selectedGame,
  editGame,

  // Edit modal
  isEditModalOpen,
  handleCloseEditModal,
  canEditSelectedGame,
  isSaving,
  location,
  isDirty,
  dirtyTaskIds,
  beginTaskEditing,
  cancelTaskEditing,
  handleModalPrimaryAction,
  handleResetChanges,
  updateSelectedGame,
  GAME_TYPE_OPTIONS,
  CLUE_EARLY_MODE_OPTIONS,
  canGenerateResults,
  isGeneratingResults,
  handleGenerateResults,
  generateResultsButtonLabel,
  selectedGameModerators,
  availableModeratorsForSelect,
  availableModeratorsMap,
  availableOrganizersForSelect,
  selectedModeratorToAdd,
  setSelectedModeratorToAdd,
  handleAddModerator,
  handleRemoveModerator,
  selectedGameAgents,
  availableAgentsForSelect,
  availableAgentsMap,
  selectedAgentToAdd,
  setSelectedAgentToAdd,
  handleAddAgent,
  handleRemoveAgent,
  editGameLocationOptions,
  editGameSeasons,
  isEditGameSeasonsLoading,
  isEditGameSeasonCreating,
  handleCreateSeasonForEditGame,
  handleAddPrice,
  handlePriceChange,
  handleRemovePrice,
  canViewCodePhotos,

  // Tasks modal
  isTasksModalOpen,
  handleCloseTasksModal,
  canEditSelectedGameTasks,
  isSelectedGameClosed,
  handleTasksModalPrimaryAction,
  expandedTaskIds,
  toggleTaskExpansion,
  handleAddTask,
  handleReorderTask,
  isTaskReorderLocked,
  isTaskRemovalLocked,
  startedTaskIds,
  isTaskCountLocked,
  handleRemoveTask,
  handleTaskFieldChange,
  handleTaskNumberChange,
  handleTaskOptionalNumberChange,
  handleTaskCheckboxChange,
  handleTaskCoordinateChange,
  handleAddTaskCode,
  handleTaskCodeChange,
  handleTaskCodePhotoChange,
  handleRemoveTaskCode,
  handleAddClue,
  handleReorderClue,
  handleTaskClueChange,
  handleRemoveClue,
  handleAddSubTask,
  handleSubTaskChange,
  handleRemoveSubTask,
  handleAddPenaltyCode,
  handlePenaltyCodeChange,
  handleRemovePenaltyCode,
  handleAddBonusCode,
  handleBonusCodeChange,
  handleRemoveBonusCode,
  onSaveBeforeCopy,
  onTasksCopied,
  onOpenCopiedTasks,
  handleSaveAndOpenTaskPreview,
  canViewGameMap,
  handleOpenGameMap,

  // Finances modal
  isFinancesModalOpen,
  handleCloseFinancesModal,
  handleFinancesModalPrimaryAction,
  handleAddFinance,
  handleFinanceChange,
  handleRemoveFinance,
  currencyFormatter,
  financesSummary,
  balanceClass,

  // History modal
  isGameHistoryModalOpen,
  handleCloseGameHistoryModal,
  handleGameHistoryRollbackSuccess,
  currentUserRole,

  // Teams modal
  isTeamsModalOpen,
  handleCloseTeamsModal,
  teamsModalState,
  removingTeamIds,
  updatingOutOfCompetitionTeamIds,
  updatingPaidGameTeamIds,
  selectedTeamToAdd,
  setSelectedTeamToAdd,
  handleAddTeamToGame,
  isAddingTeam,
  handleRemoveTeamFromGame,
  handleToggleTeamOutOfCompetition,
  handleToggleTeamPaidGame,
  handleRefreshTeamsModalData,
  isTeamsModalReadOnly,

  // Register modal
  isRegisterModalOpen,
  handleCloseRegisterModal,
  isRegisterSubmitting,
  handleSubmitRegister,
  registerTeamId,
  registerGameId,
  setRegisterTeamId,
  setRegisterGameId,
  isRegisterModalFromCard,
  registerModalGameName,
  registerParticipationMode,
  shouldHideRegisterGameIdField,
  registerFeedback,
  isRegisterTeamsLoading,
  registerTeams,
  currentUserId,

  // Create game modal
  isCreateGameModalOpen,
  handleCloseCreateGameModal,
  isCreatingGame,
  handleCreateGame,
  newGameName,
  setNewGameName,
  newGameIsRated,
  setNewGameIsRated,
  createGameType,
  setCreateGameType,
  createGameMode,
  setCreateGameMode,
  cloneSourceGameId,
  setCloneSourceGameId,
  canAddCloneToStage,
  addCloneToStage,
  setAddCloneToStage,
  createGameCloneSourceOptions,
  isCloneSourceGamesLoading,
  createGameLocation,
  setCreateGameLocation,
  createGameOrganizerId,
  setCreateGameOrganizerId,
  createGameSeasonId,
  setCreateGameSeasonId,
  createGameSeasons,
  isCreateGameSeasonsLoading,
  isCreateGameSeasonCreating,
  handleCreateSeasonForCreateGame,
  createGameLocationOptions,
  createGameCloneOptions,
  handleChangeCreateGameCloneOption,
  isCreateGameActionDisabled,
  createGameFeedback,

  // Description modal
  isDescriptionModalOpen,
  handleCloseDescriptionModal,
  gameTypeLabel,
  plannedStartLabel,
  canViewRestrictedGameInfo,
  canViewGameResults,
  handleOpenResultsModal,
  participationSummaryLabel,
  canJoinGameFromDescription,
  canEnterGameFromDescription,
  canCancelGameRegistrationFromDescription,
  handleJoinGameFromDescription,
  handleEnterGameFromDescription,
  handleCancelGameRegistrationFromDescription,
  isGameRegistrationSubmittingFromDescription,
  taskDurationLabel,
  cluesDurationLabel,
  clueModeDetails,
  breakDurationLabel,
  taskFailurePenaltyLabel,
  manyCodesLimitLabel,
  manyCodesPenaltyLabel,

  // Tasks view modal
  isTasksViewModalOpen,
  handleCloseTasksViewModal,

  // Results modal
  isResultsModalOpen,
  handleCloseResultsModal,
  resultsModalState,
}) => {
  const gameForEdit = editGame ?? selectedGame
  const hasSelectedGame = Boolean(selectedGame)
  const taskCountLabel = useMemo(
    () => buildGameTaskCountLabel(getVisibleGameTaskCounts(selectedGame)),
    [selectedGame],
  )

  return (
    <>
      {gameForEdit ? (
        <GameEditModal
          selectedGame={gameForEdit}
          isEditModalOpen={isEditModalOpen}
          handleCloseEditModal={handleCloseEditModal}
          canEditSelectedGame={canEditSelectedGame}
          isSaving={isSaving}
          location={location}
          isDirty={isDirty}
          handleModalPrimaryAction={handleModalPrimaryAction}
          handleResetChanges={handleResetChanges}
          updateSelectedGame={updateSelectedGame}
          GAME_TYPE_OPTIONS={GAME_TYPE_OPTIONS}
          CLUE_EARLY_MODE_OPTIONS={CLUE_EARLY_MODE_OPTIONS}
          canGenerateResults={canGenerateResults}
          isGeneratingResults={isGeneratingResults}
          handleGenerateResults={handleGenerateResults}
          generateResultsButtonLabel={generateResultsButtonLabel}
          selectedGameModerators={selectedGameModerators}
          availableModeratorsForSelect={availableModeratorsForSelect}
          availableModeratorsMap={availableModeratorsMap}
          availableOrganizersForSelect={availableOrganizersForSelect}
          selectedModeratorToAdd={selectedModeratorToAdd}
          setSelectedModeratorToAdd={setSelectedModeratorToAdd}
          handleAddModerator={handleAddModerator}
          handleRemoveModerator={handleRemoveModerator}
          selectedGameAgents={selectedGameAgents}
          availableAgentsForSelect={availableAgentsForSelect}
          availableAgentsMap={availableAgentsMap}
          selectedAgentToAdd={selectedAgentToAdd}
          setSelectedAgentToAdd={setSelectedAgentToAdd}
          handleAddAgent={handleAddAgent}
          handleRemoveAgent={handleRemoveAgent}
          editGameLocationOptions={editGameLocationOptions}
          editGameSeasons={editGameSeasons}
          isEditGameSeasonsLoading={isEditGameSeasonsLoading}
          isEditGameSeasonCreating={isEditGameSeasonCreating}
          handleCreateSeasonForEditGame={handleCreateSeasonForEditGame}
          handleAddPrice={handleAddPrice}
          handlePriceChange={handlePriceChange}
          handleRemovePrice={handleRemovePrice}
          canViewCodePhotos={canViewCodePhotos}
        />
      ) : null}

      {gameForEdit ? (
        <GameTasksEditModal
          currentUserRole={currentUserRole}
          selectedGame={gameForEdit}
          isEditModalOpen={isTasksModalOpen}
          handleCloseEditModal={handleCloseTasksModal}
          canEditSelectedGame={canEditSelectedGameTasks}
          isGameClosed={isSelectedGameClosed}
          isSaving={isSaving}
          location={location}
          isDirty={isDirty}
          dirtyTaskIds={dirtyTaskIds}
          beginTaskEditing={beginTaskEditing}
          cancelTaskEditing={cancelTaskEditing}
          handleModalPrimaryAction={handleTasksModalPrimaryAction}
          handleResetChanges={handleResetChanges}
          expandedTaskIds={expandedTaskIds}
          toggleTaskExpansion={toggleTaskExpansion}
          handleAddTask={handleAddTask}
          handleReorderTask={handleReorderTask}
          isTaskReorderLocked={isTaskReorderLocked}
          isTaskRemovalLocked={isTaskRemovalLocked}
          startedTaskIds={startedTaskIds}
          isTaskCountLocked={isTaskCountLocked}
          handleRemoveTask={handleRemoveTask}
          handleTaskFieldChange={handleTaskFieldChange}
          handleTaskNumberChange={handleTaskNumberChange}
          handleTaskOptionalNumberChange={handleTaskOptionalNumberChange}
          handleTaskCheckboxChange={handleTaskCheckboxChange}
          handleTaskCoordinateChange={handleTaskCoordinateChange}
          handleAddTaskCode={handleAddTaskCode}
          handleTaskCodeChange={handleTaskCodeChange}
          handleTaskCodePhotoChange={handleTaskCodePhotoChange}
          handleRemoveTaskCode={handleRemoveTaskCode}
          handleAddClue={handleAddClue}
          handleReorderClue={handleReorderClue}
          handleTaskClueChange={handleTaskClueChange}
          handleRemoveClue={handleRemoveClue}
          handleAddSubTask={handleAddSubTask}
          handleSubTaskChange={handleSubTaskChange}
          handleRemoveSubTask={handleRemoveSubTask}
          handleAddPenaltyCode={handleAddPenaltyCode}
          handlePenaltyCodeChange={handlePenaltyCodeChange}
          handleRemovePenaltyCode={handleRemovePenaltyCode}
          handleAddBonusCode={handleAddBonusCode}
          handleBonusCodeChange={handleBonusCodeChange}
          handleRemoveBonusCode={handleRemoveBonusCode}
          selectedGameAgents={selectedGameAgents}
          canViewCodePhotos={canViewCodePhotos}
          updateSelectedGame={updateSelectedGame}
          onSaveBeforeCopy={onSaveBeforeCopy}
          onTasksCopied={onTasksCopied}
          onOpenCopiedTasks={onOpenCopiedTasks}
          handleSaveAndOpenTaskPreview={handleSaveAndOpenTaskPreview}
          canViewGameMap={canViewGameMap}
          handleOpenGameMap={handleOpenGameMap}
        />
      ) : null}

      {hasSelectedGame ? (
        <GameTeamsModal
          selectedGame={selectedGame}
          isTeamsModalOpen={isTeamsModalOpen}
          handleCloseTeamsModal={handleCloseTeamsModal}
          teamsModalState={teamsModalState}
          removingTeamIds={removingTeamIds}
          updatingOutOfCompetitionTeamIds={updatingOutOfCompetitionTeamIds}
          updatingPaidGameTeamIds={updatingPaidGameTeamIds}
          selectedTeamToAdd={selectedTeamToAdd}
          setSelectedTeamToAdd={setSelectedTeamToAdd}
          handleAddTeamToGame={handleAddTeamToGame}
          isAddingTeam={isAddingTeam}
          handleRemoveTeamFromGame={handleRemoveTeamFromGame}
          handleToggleTeamOutOfCompetition={handleToggleTeamOutOfCompetition}
          handleToggleTeamPaidGame={handleToggleTeamPaidGame}
          handleRefreshTeamsModalData={handleRefreshTeamsModalData}
          currentUserRole={currentUserRole}
          isReadOnly={isTeamsModalReadOnly}
        />
      ) : null}

      <GameRegisterModal
        isRegisterModalOpen={isRegisterModalOpen}
        handleCloseRegisterModal={handleCloseRegisterModal}
        isRegisterSubmitting={isRegisterSubmitting}
        handleSubmitRegister={handleSubmitRegister}
        registerTeamId={registerTeamId}
        registerGameId={registerGameId}
        setRegisterTeamId={setRegisterTeamId}
        setRegisterGameId={setRegisterGameId}
        isRegisterModalFromCard={isRegisterModalFromCard}
        registerModalGameName={registerModalGameName}
        participationMode={registerParticipationMode}
        shouldHideRegisterGameIdField={shouldHideRegisterGameIdField}
        registerFeedback={registerFeedback}
        isRegisterTeamsLoading={isRegisterTeamsLoading}
        registerTeams={registerTeams}
        location={location}
        currentUserId={currentUserId}
      />

      <GameCreateModal
        isCreateGameModalOpen={isCreateGameModalOpen}
        handleCloseCreateGameModal={handleCloseCreateGameModal}
        isCreatingGame={isCreatingGame}
        handleCreateGame={handleCreateGame}
        newGameName={newGameName}
        setNewGameName={setNewGameName}
        newGameIsRated={newGameIsRated}
        setNewGameIsRated={setNewGameIsRated}
        createGameType={createGameType}
        setCreateGameType={setCreateGameType}
        gameTypeOptions={GAME_TYPE_OPTIONS}
        createGameMode={createGameMode}
        setCreateGameMode={setCreateGameMode}
        cloneSourceGameId={cloneSourceGameId}
        setCloneSourceGameId={setCloneSourceGameId}
        canAddCloneToStage={canAddCloneToStage}
        addCloneToStage={addCloneToStage}
        setAddCloneToStage={setAddCloneToStage}
        cloneSourceGames={createGameCloneSourceOptions}
        isCloneSourceGamesLoading={isCloneSourceGamesLoading}
        createGameLocation={createGameLocation}
        setCreateGameLocation={setCreateGameLocation}
        createGameOrganizerId={createGameOrganizerId}
        setCreateGameOrganizerId={setCreateGameOrganizerId}
        availableOrganizersForSelect={availableOrganizersForSelect}
        createGameSeasonId={createGameSeasonId}
        setCreateGameSeasonId={setCreateGameSeasonId}
        createGameSeasons={createGameSeasons}
        isCreateGameSeasonsLoading={isCreateGameSeasonsLoading}
        isCreateGameSeasonCreating={isCreateGameSeasonCreating}
        handleCreateSeasonForCreateGame={handleCreateSeasonForCreateGame}
        createGameLocationOptions={createGameLocationOptions}
        cloneOptions={createGameCloneOptions}
        onCloneOptionChange={handleChangeCreateGameCloneOption}
        isCreateGameActionDisabled={isCreateGameActionDisabled}
        createGameFeedback={createGameFeedback}
      />

      {gameForEdit ? (
        <GameFinancesModal
          selectedGame={gameForEdit}
          isOpen={isFinancesModalOpen}
          onClose={handleCloseFinancesModal}
          canEditSelectedGame={canEditSelectedGame}
          isSaving={isSaving}
          isDirty={isDirty}
          location={location}
          handlePrimaryAction={handleFinancesModalPrimaryAction}
          handleResetChanges={handleResetChanges}
          handleAddFinance={handleAddFinance}
          handleFinanceChange={handleFinanceChange}
          handleRemoveFinance={handleRemoveFinance}
          currencyFormatter={currencyFormatter}
          financesSummary={financesSummary}
          balanceClass={balanceClass}
        />
      ) : null}

      {hasSelectedGame ? (
        <GameHistoryModal
          selectedGame={selectedGame}
          isOpen={isGameHistoryModalOpen}
          onClose={handleCloseGameHistoryModal}
          onRollbackSuccess={handleGameHistoryRollbackSuccess}
          currentUserRole={currentUserRole}
        />
      ) : null}

      {hasSelectedGame ? (
        <GameDescriptionModal
          selectedGame={selectedGame}
          isDescriptionModalOpen={isDescriptionModalOpen}
          handleCloseDescriptionModal={handleCloseDescriptionModal}
          gameTypeLabel={gameTypeLabel}
          plannedStartLabel={plannedStartLabel}
          canViewRestrictedGameInfo={canViewRestrictedGameInfo}
          canViewGameResults={canViewGameResults}
          handleOpenResultsModal={handleOpenResultsModal}
          participationSummaryLabel={participationSummaryLabel}
          canJoinGame={canJoinGameFromDescription}
          canEnterGame={canEnterGameFromDescription}
          canCancelRegistration={canCancelGameRegistrationFromDescription}
          onJoinGame={handleJoinGameFromDescription}
          onEnterGame={handleEnterGameFromDescription}
          onCancelRegistration={handleCancelGameRegistrationFromDescription}
          isRegistrationSubmitting={isGameRegistrationSubmittingFromDescription}
          taskDurationLabel={taskDurationLabel}
          cluesDurationLabel={cluesDurationLabel}
          clueModeDetails={clueModeDetails}
          breakDurationLabel={breakDurationLabel}
          taskFailurePenaltyLabel={taskFailurePenaltyLabel}
          manyCodesLimitLabel={manyCodesLimitLabel}
          manyCodesPenaltyLabel={manyCodesPenaltyLabel}
          taskCountLabel={taskCountLabel}
          currencyFormatter={currencyFormatter}
        />
      ) : null}

      <GameResultsModal
        isResultsModalOpen={isResultsModalOpen}
        handleCloseResultsModal={handleCloseResultsModal}
        resultsModalState={resultsModalState}
      />

      {hasSelectedGame ? (
        <GameTasksViewModal
          isTasksViewModalOpen={isTasksViewModalOpen}
          handleCloseTasksViewModal={handleCloseTasksViewModal}
          selectedGame={selectedGame}
          canViewCodePhotos={canViewCodePhotos}
        />
      ) : null}
    </>
  )
}

const registerFeedbackShape = PropTypes.shape({
  type: PropTypes.string.isRequired,
  message: PropTypes.string.isRequired,
})

const teamShape = PropTypes.shape({
  id: PropTypes.string.isRequired,
  teamName: PropTypes.string,
  teamDescription: PropTypes.string,
  teamId: PropTypes.string,
  outOfCompetition: PropTypes.bool,
})

const availableTeamShape = PropTypes.shape({
  id: PropTypes.string.isRequired,
  name: PropTypes.string,
  members: PropTypes.array,
  membersCount: PropTypes.number,
})

const moderatorShape = PropTypes.oneOfType([
  PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    username: PropTypes.string,
    telegramId: PropTypes.string,
  }),
  PropTypes.string,
])

const moderatorOptionShape = PropTypes.shape({
  id: PropTypes.string.isRequired,
  name: PropTypes.string,
  username: PropTypes.string,
  telegramId: PropTypes.string,
})

const agentShape = PropTypes.shape({
  id: PropTypes.string,
  userId: PropTypes.string,
  name: PropTypes.string,
  username: PropTypes.string,
  telegramId: PropTypes.string,
})

GameModals.propTypes = {
  selectedGame: PropTypes.shape({ id: PropTypes.string }),
  editGame: PropTypes.shape({ id: PropTypes.string }),

  // Edit modal
  isEditModalOpen: PropTypes.bool.isRequired,
  handleCloseEditModal: PropTypes.func.isRequired,
  canEditSelectedGame: PropTypes.bool.isRequired,
  isSaving: PropTypes.bool.isRequired,
  location: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.shape({ city: PropTypes.string }),
  ]),
  isDirty: PropTypes.bool.isRequired,
  dirtyTaskIds: PropTypes.arrayOf(PropTypes.string),
  beginTaskEditing: PropTypes.func.isRequired,
  cancelTaskEditing: PropTypes.func.isRequired,
  handleModalPrimaryAction: PropTypes.func.isRequired,
  handleResetChanges: PropTypes.func.isRequired,
  updateSelectedGame: PropTypes.func.isRequired,
  GAME_TYPE_OPTIONS: PropTypes.array.isRequired,
  CLUE_EARLY_MODE_OPTIONS: PropTypes.array.isRequired,
  canGenerateResults: PropTypes.bool.isRequired,
  isGeneratingResults: PropTypes.bool.isRequired,
  handleGenerateResults: PropTypes.func.isRequired,
  generateResultsButtonLabel: PropTypes.string.isRequired,
  selectedGameModerators: PropTypes.arrayOf(moderatorShape).isRequired,
  availableModeratorsForSelect:
    PropTypes.arrayOf(moderatorOptionShape).isRequired,
  availableModeratorsMap: PropTypes.instanceOf(Map).isRequired,
  availableOrganizersForSelect: PropTypes.array.isRequired,
  selectedModeratorToAdd: PropTypes.string.isRequired,
  setSelectedModeratorToAdd: PropTypes.func.isRequired,
  handleAddModerator: PropTypes.func.isRequired,
  handleRemoveModerator: PropTypes.func.isRequired,
  selectedGameAgents: PropTypes.arrayOf(agentShape).isRequired,
  availableAgentsForSelect: PropTypes.arrayOf(agentShape).isRequired,
  availableAgentsMap: PropTypes.instanceOf(Map).isRequired,
  selectedAgentToAdd: PropTypes.string.isRequired,
  setSelectedAgentToAdd: PropTypes.func.isRequired,
  handleAddAgent: PropTypes.func.isRequired,
  handleRemoveAgent: PropTypes.func.isRequired,
  editGameLocationOptions: PropTypes.array,
  editGameSeasons: PropTypes.array,
  isEditGameSeasonsLoading: PropTypes.bool,
  isEditGameSeasonCreating: PropTypes.bool,
  handleCreateSeasonForEditGame: PropTypes.func.isRequired,
  handleAddPrice: PropTypes.func.isRequired,
  handlePriceChange: PropTypes.func.isRequired,
  handleRemovePrice: PropTypes.func.isRequired,
  canViewCodePhotos: PropTypes.bool,

  // Tasks modal
  isTasksModalOpen: PropTypes.bool.isRequired,
  handleCloseTasksModal: PropTypes.func.isRequired,
  canEditSelectedGameTasks: PropTypes.bool.isRequired,
  isSelectedGameClosed: PropTypes.bool,
  handleTasksModalPrimaryAction: PropTypes.func.isRequired,
  expandedTaskIds: PropTypes.array.isRequired,
  toggleTaskExpansion: PropTypes.func.isRequired,
  handleAddTask: PropTypes.func.isRequired,
  handleReorderTask: PropTypes.func.isRequired,
  isTaskReorderLocked: PropTypes.func.isRequired,
  isTaskRemovalLocked: PropTypes.func.isRequired,
  startedTaskIds: PropTypes.arrayOf(PropTypes.string),
  isTaskCountLocked: PropTypes.bool.isRequired,
  handleRemoveTask: PropTypes.func.isRequired,
  handleTaskFieldChange: PropTypes.func.isRequired,
  handleTaskNumberChange: PropTypes.func.isRequired,
  handleTaskOptionalNumberChange: PropTypes.func.isRequired,
  handleTaskCheckboxChange: PropTypes.func.isRequired,
  handleTaskCoordinateChange: PropTypes.func.isRequired,
  handleAddTaskCode: PropTypes.func.isRequired,
  handleTaskCodeChange: PropTypes.func.isRequired,
  handleTaskCodePhotoChange: PropTypes.func.isRequired,
  handleRemoveTaskCode: PropTypes.func.isRequired,
  handleAddClue: PropTypes.func.isRequired,
  handleReorderClue: PropTypes.func.isRequired,
  handleTaskClueChange: PropTypes.func.isRequired,
  handleRemoveClue: PropTypes.func.isRequired,
  handleAddSubTask: PropTypes.func.isRequired,
  handleSubTaskChange: PropTypes.func.isRequired,
  handleRemoveSubTask: PropTypes.func.isRequired,
  handleAddPenaltyCode: PropTypes.func.isRequired,
  handlePenaltyCodeChange: PropTypes.func.isRequired,
  handleRemovePenaltyCode: PropTypes.func.isRequired,
  handleAddBonusCode: PropTypes.func.isRequired,
  handleBonusCodeChange: PropTypes.func.isRequired,
  handleRemoveBonusCode: PropTypes.func.isRequired,
  onSaveBeforeCopy: PropTypes.func.isRequired,
  onTasksCopied: PropTypes.func.isRequired,
  onOpenCopiedTasks: PropTypes.func.isRequired,
  handleSaveAndOpenTaskPreview: PropTypes.func.isRequired,
  canViewGameMap: PropTypes.bool,
  handleOpenGameMap: PropTypes.func,

  // Finances modal
  isFinancesModalOpen: PropTypes.bool.isRequired,
  handleCloseFinancesModal: PropTypes.func.isRequired,
  handleFinancesModalPrimaryAction: PropTypes.func.isRequired,
  handleAddFinance: PropTypes.func.isRequired,
  handleFinanceChange: PropTypes.func.isRequired,
  handleRemoveFinance: PropTypes.func.isRequired,
  currencyFormatter: PropTypes.instanceOf(Intl.NumberFormat).isRequired,
  financesSummary: PropTypes.shape({
    income: PropTypes.number.isRequired,
    expense: PropTypes.number.isRequired,
    balance: PropTypes.number.isRequired,
  }).isRequired,
  balanceClass: PropTypes.string.isRequired,

  // History modal
  isGameHistoryModalOpen: PropTypes.bool.isRequired,
  handleCloseGameHistoryModal: PropTypes.func.isRequired,
  handleGameHistoryRollbackSuccess: PropTypes.func.isRequired,

  // Teams modal
  isTeamsModalOpen: PropTypes.bool.isRequired,
  handleCloseTeamsModal: PropTypes.func.isRequired,
  teamsModalState: PropTypes.shape({
    error: PropTypes.string,
    isLoading: PropTypes.bool.isRequired,
    gameTeams: PropTypes.arrayOf(teamShape).isRequired,
    availableTeams: PropTypes.arrayOf(availableTeamShape).isRequired,
  }).isRequired,
  removingTeamIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  updatingOutOfCompetitionTeamIds: PropTypes.arrayOf(PropTypes.string)
    .isRequired,
  updatingPaidGameTeamIds: PropTypes.arrayOf(PropTypes.string),
  selectedTeamToAdd: PropTypes.string,
  setSelectedTeamToAdd: PropTypes.func.isRequired,
  handleAddTeamToGame: PropTypes.func.isRequired,
  isAddingTeam: PropTypes.bool.isRequired,
  handleRemoveTeamFromGame: PropTypes.func.isRequired,
  handleToggleTeamOutOfCompetition: PropTypes.func.isRequired,
  handleToggleTeamPaidGame: PropTypes.func,
  handleRefreshTeamsModalData: PropTypes.func,
  isTeamsModalReadOnly: PropTypes.bool,

  // Register modal
  isRegisterModalOpen: PropTypes.bool.isRequired,
  handleCloseRegisterModal: PropTypes.func.isRequired,
  isRegisterSubmitting: PropTypes.bool.isRequired,
  handleSubmitRegister: PropTypes.func.isRequired,
  registerTeamId: PropTypes.string.isRequired,
  registerGameId: PropTypes.string.isRequired,
  setRegisterTeamId: PropTypes.func.isRequired,
  setRegisterGameId: PropTypes.func.isRequired,
  isRegisterModalFromCard: PropTypes.bool,
  registerModalGameName: PropTypes.string,
  registerParticipationMode: PropTypes.oneOf(['team', 'player']),
  shouldHideRegisterGameIdField: PropTypes.bool,
  registerFeedback: registerFeedbackShape,
  isRegisterTeamsLoading: PropTypes.bool.isRequired,
  registerTeams: PropTypes.arrayOf(
    PropTypes.shape({ id: PropTypes.string.isRequired }),
  ).isRequired,
  currentUserId: PropTypes.string,

  // Create game modal
  isCreateGameModalOpen: PropTypes.bool.isRequired,
  handleCloseCreateGameModal: PropTypes.func.isRequired,
  isCreatingGame: PropTypes.bool.isRequired,
  handleCreateGame: PropTypes.func.isRequired,
  newGameName: PropTypes.string.isRequired,
  setNewGameName: PropTypes.func.isRequired,
  newGameIsRated: PropTypes.bool.isRequired,
  setNewGameIsRated: PropTypes.func.isRequired,
  createGameType: PropTypes.oneOf(['classic', 'photo', 'story']).isRequired,
  setCreateGameType: PropTypes.func.isRequired,
  createGameMode: PropTypes.oneOf(['empty', 'clone']).isRequired,
  setCreateGameMode: PropTypes.func.isRequired,
  cloneSourceGameId: PropTypes.string.isRequired,
  setCloneSourceGameId: PropTypes.func.isRequired,
  canAddCloneToStage: PropTypes.bool.isRequired,
  addCloneToStage: PropTypes.bool.isRequired,
  setAddCloneToStage: PropTypes.func.isRequired,
  createGameCloneSourceOptions: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      location: PropTypes.string,
      status: PropTypes.string,
      stageId: PropTypes.string,
      stageName: PropTypes.string,
      stageResultPublished: PropTypes.bool,
    }),
  ).isRequired,
  isCloneSourceGamesLoading: PropTypes.bool,
  createGameLocation: PropTypes.string.isRequired,
  setCreateGameLocation: PropTypes.func.isRequired,
  createGameOrganizerId: PropTypes.string,
  setCreateGameOrganizerId: PropTypes.func,
  createGameSeasonId: PropTypes.string.isRequired,
  setCreateGameSeasonId: PropTypes.func.isRequired,
  createGameSeasons: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
      location: PropTypes.string,
    }),
  ),
  isCreateGameSeasonsLoading: PropTypes.bool,
  isCreateGameSeasonCreating: PropTypes.bool,
  handleCreateSeasonForCreateGame: PropTypes.func.isRequired,
  createGameLocationOptions: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
    }),
  ).isRequired,
  createGameCloneOptions: PropTypes.shape({
    basic: PropTypes.bool,
    rules: PropTypes.bool,
    captainRules: PropTypes.bool,
    tasks: PropTypes.bool,
    locations: PropTypes.bool,
    moderators: PropTypes.bool,
    publication: PropTypes.bool,
    prices: PropTypes.bool,
  }).isRequired,
  handleChangeCreateGameCloneOption: PropTypes.func.isRequired,
  isCreateGameActionDisabled: PropTypes.bool.isRequired,
  createGameFeedback: registerFeedbackShape,

  // Description modal
  isDescriptionModalOpen: PropTypes.bool.isRequired,
  handleCloseDescriptionModal: PropTypes.func.isRequired,
  gameTypeLabel: PropTypes.string.isRequired,
  plannedStartLabel: PropTypes.string.isRequired,
  canViewRestrictedGameInfo: PropTypes.bool.isRequired,
  canViewGameResults: PropTypes.bool.isRequired,
  handleOpenResultsModal: PropTypes.func.isRequired,
  participationSummaryLabel: PropTypes.string,
  canJoinGameFromDescription: PropTypes.bool,
  canEnterGameFromDescription: PropTypes.bool,
  canCancelGameRegistrationFromDescription: PropTypes.bool,
  handleJoinGameFromDescription: PropTypes.func,
  handleEnterGameFromDescription: PropTypes.func,
  handleCancelGameRegistrationFromDescription: PropTypes.func,
  isGameRegistrationSubmittingFromDescription: PropTypes.bool,
  taskDurationLabel: PropTypes.string.isRequired,
  cluesDurationLabel: PropTypes.string.isRequired,
  clueModeDetails: PropTypes.shape({
    modeLabel: PropTypes.string.isRequired,
    valueLabel: PropTypes.string.isRequired,
  }).isRequired,
  breakDurationLabel: PropTypes.string.isRequired,
  taskFailurePenaltyLabel: PropTypes.string.isRequired,
  manyCodesLimitLabel: PropTypes.string,
  manyCodesPenaltyLabel: PropTypes.string,

  // Tasks view modal
  isTasksViewModalOpen: PropTypes.bool.isRequired,
  handleCloseTasksViewModal: PropTypes.func.isRequired,

  // Results modal
  isResultsModalOpen: PropTypes.bool.isRequired,
  handleCloseResultsModal: PropTypes.func.isRequired,
  resultsModalState: PropTypes.shape({
    isLoading: PropTypes.bool.isRequired,
    error: PropTypes.string,
    gameId: PropTypes.string,
    gameName: PropTypes.string,
    rows: PropTypes.array,
    teamsCount: PropTypes.number,
    participantsCount: PropTypes.number,
    computed: PropTypes.object,
    interactiveResultsUrl: PropTypes.string,
    userParticipationTeamIds: PropTypes.arrayOf(PropTypes.string),
  }).isRequired,
}

GameModals.defaultProps = {
  selectedGame: null,
  editGame: null,
  location: null,
  isRegisterModalFromCard: false,
  registerModalGameName: '',
  registerParticipationMode: 'team',
  shouldHideRegisterGameIdField: false,
  registerFeedback: null,
  currentUserId: null,
  currentUserRole: null,
  canViewCodePhotos: false,
  canViewGameMap: false,
  handleOpenGameMap: undefined,
  isSelectedGameClosed: false,
  isCloneSourceGamesLoading: false,
  createGameOrganizerId: '',
  setCreateGameOrganizerId: () => {},
  selectedTeamToAdd: '',
  updatingPaidGameTeamIds: [],
  handleToggleTeamPaidGame: undefined,
  handleRefreshTeamsModalData: undefined,
  createGameSeasons: [],
  isCreateGameSeasonsLoading: false,
  isCreateGameSeasonCreating: false,
  createGameLocationOptions: [],
  createGameFeedback: null,
  participationSummaryLabel: '',
  canJoinGameFromDescription: false,
  canEnterGameFromDescription: false,
  canCancelGameRegistrationFromDescription: false,
  handleJoinGameFromDescription: undefined,
  handleEnterGameFromDescription: undefined,
  handleCancelGameRegistrationFromDescription: undefined,
  isGameRegistrationSubmittingFromDescription: false,
  editGameLocationOptions: [],
  editGameSeasons: [],
  isEditGameSeasonsLoading: false,
  isEditGameSeasonCreating: false,
  manyCodesLimitLabel: null,
  manyCodesPenaltyLabel: null,
}

export default memo(GameModals)
