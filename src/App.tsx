import { useEffect, type ReactNode } from 'react'
import { noteSoundGesture, setSoundVolumeScale } from './fx'
import { setHumorConfig } from './humor'
import { useCardTable } from './hooks/useCardTable'
import { Home } from './components/Home'
import { FriendsLobby } from './components/FriendsLobby'
import { Stats } from './components/Stats'
import { Table } from './components/Table'
import { SpadesTable } from './components/SpadesTable'
import { EuchreTable } from './components/EuchreTable'
import { Settings } from './components/Settings'
import { PwaUpdateTip } from './components/PwaUpdateTip'
import { roomServerUrl } from './multiplayer/publicWs'
import { snapshotRoomRules } from './multiplayer/roomRules'
import './App.css'

function withUpdateTip(node: ReactNode) {
  return (
    <>
      {node}
      <PwaUpdateTip />
    </>
  )
}

export default function App() {
  const app = useCardTable()

  useEffect(() => {
    document.documentElement.setAttribute('data-card-back', app.prefs.cardBack)
    document.documentElement.setAttribute('data-card-size', app.prefs.cardSize)
    document.documentElement.setAttribute(
      'data-four-color',
      app.prefs.fourColorSuits ? 'on' : 'off',
    )
    const systemReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.documentElement.setAttribute(
      'data-reduce-motion',
      app.prefs.reduceMotion || systemReduce ? 'true' : 'false',
    )
    document.documentElement.setAttribute(
      'data-left-hand',
      app.prefs.leftHandLayout ? 'true' : 'false',
    )
  }, [
    app.prefs.cardBack,
    app.prefs.cardSize,
    app.prefs.fourColorSuits,
    app.prefs.reduceMotion,
    app.prefs.leftHandLayout,
  ])

  useEffect(() => {
    setSoundVolumeScale(app.prefs.soundVolume)
  }, [app.prefs.soundVolume])

  useEffect(() => {
    const unlock = () => noteSoundGesture()
    // Capture: a card tap stops the event before it bubbles.
    window.addEventListener('pointerdown', unlock, true)
    window.addEventListener('keydown', unlock, true)
    return () => {
      window.removeEventListener('pointerdown', unlock, true)
      window.removeEventListener('keydown', unlock, true)
    }
  }, [])

  useEffect(() => {
    setHumorConfig(app.prefs.humorMode, app.prefs.humorIntensity)
  }, [app.prefs.humorMode, app.prefs.humorIntensity])

  if (app.screen === 'home') {
    return withUpdateTip(
      <Home
        saves={app.saves}
        homeEpoch={app.homeEpoch}
        showCareerBar={app.prefs.showCareerBar}
        showDailyChallenges={app.prefs.showDailyChallenges}
        showRecentMatches={app.prefs.showRecentMatches}
        onPlayGame={app.playGame}
        onPlayDailyHearts={app.playDailyHearts}
        onPlayDailySpades={app.playDailySpades}
        onPlayDailyEuchre={app.playDailyEuchre}
        onContinueGame={app.continueGame}
        onPlayFriends={app.playFriends}
        onJoinFriends={app.joinFriends}
        onSettings={() => app.openSettings('home')}
        onStats={app.openStats}
      />
    )
  }

  if (app.screen === 'friends') {
    return withUpdateTip(
      <>
        <FriendsLobby
          wsUrl={roomServerUrl()}
          gameId={app.friendsGameId ?? 'hearts'}
          name={app.friendsName}
          initialCode={app.friendsRoomCode}
          onLeave={app.leaveFriends}
          onLobbyGame={app.setFriendsGame}
          onSettings={() => app.openSettings('friends')}
          onDisplayName={(n) => app.onUpdateName(0, n)}
          feltStyle={app.prefs.feltStyle}
          hapticsEnabled={app.prefs.hapticsEnabled}
          soundEnabled={app.prefs.soundEnabled}
          humorMode={app.prefs.humorMode}
          leftHandLayout={app.prefs.leftHandLayout}
          gameSpeed={app.prefs.gameSpeed}
          coachTipsEnabled={app.prefs.coachTipsEnabled}
          skipRecaps={app.prefs.skipRecaps}
          houseRules={snapshotRoomRules(app.friendsGameId ?? 'hearts', app.prefs)}
          achievementToast={app.achievementToast}
          onAchievementDone={app.dismissAchievementToast}
          onUnlocks={app.queueUnlocks}
        />
        {app.settingsOpen && (
          <div className="settings-overlay">
            <Settings
              prefs={app.prefs}
              activeGame={app.friendsGameId ?? app.activeGame}
              friendsTable
              onBack={app.closeSettings}
              onUpdateDifficulty={app.onUpdateDifficulty}
              onUpdateName={app.onUpdateName}
              onUpdateCharacter={app.onUpdateCharacter}
              onUpdateRules={app.onUpdateRules}
              onUpdateSpadesRules={app.onUpdateSpadesRules}
              onUpdateEuchreRules={app.onUpdateEuchreRules}
              onSetGameSpeed={app.sharedPrefs.setGameSpeed}
              onSetAutoFinishHand={app.sharedPrefs.setAutoFinishHand}
              onSetFeltStyle={app.sharedPrefs.setFeltStyle}
              onSetCardBack={app.sharedPrefs.setCardBack}
              onSetHapticsEnabled={app.sharedPrefs.setHapticsEnabled}
              onSetSoundEnabled={app.sharedPrefs.setSoundEnabled}
              onSetSoundVolume={app.sharedPrefs.setSoundVolume}
              onSetShowCareerBar={app.sharedPrefs.setShowCareerBar}
              onSetShowDailyChallenges={app.sharedPrefs.setShowDailyChallenges}
              onSetShowRecentMatches={app.sharedPrefs.setShowRecentMatches}
              onSetLeftHandLayout={app.sharedPrefs.setLeftHandLayout}
              onSetHumorMode={app.sharedPrefs.setHumorMode}
              onSetHumorIntensity={app.sharedPrefs.setHumorIntensity}
              onSetCoachTipsEnabled={app.sharedPrefs.setCoachTipsEnabled}
              onSetReduceMotion={app.sharedPrefs.setReduceMotion}
              onSetSkipRecaps={app.sharedPrefs.setSkipRecaps}
              onSetCardSize={app.sharedPrefs.setCardSize}
              onSetFourColorSuits={app.sharedPrefs.setFourColorSuits}
              onSetPassAndPlay={app.sharedPrefs.setPassAndPlay}
              onSetHumanSeat={app.sharedPrefs.setHumanSeat}
            />
          </div>
        )}
      </>
    )
  }

  if (app.screen === 'stats') {
    return withUpdateTip(
      <Stats
        key={`${app.statsGame}-${app.statsFocus}`}
        initialGame={app.statsGame}
        initialFocus={app.statsFocus}
        onBack={app.closeStats}
      />
    )
  }

  if (app.screen === 'settings') {
    return withUpdateTip(
      <Settings
        prefs={app.prefs}
        activeGame={app.activeGame}
        onBack={app.closeSettings}
        onStats={() => app.openStats()}
        onUpdateDifficulty={app.onUpdateDifficulty}
        onUpdateName={app.onUpdateName}
        onUpdateCharacter={app.onUpdateCharacter}
        onUpdateRules={app.onUpdateRules}
        onUpdateSpadesRules={app.onUpdateSpadesRules}
        onUpdateEuchreRules={app.onUpdateEuchreRules}
        onSetGameSpeed={app.sharedPrefs.setGameSpeed}
        onSetAutoFinishHand={app.sharedPrefs.setAutoFinishHand}
        onSetFeltStyle={app.sharedPrefs.setFeltStyle}
        onSetCardBack={app.sharedPrefs.setCardBack}
        onSetHapticsEnabled={app.sharedPrefs.setHapticsEnabled}
        onSetSoundEnabled={app.sharedPrefs.setSoundEnabled}
        onSetSoundVolume={app.sharedPrefs.setSoundVolume}
        onSetShowCareerBar={app.sharedPrefs.setShowCareerBar}
        onSetShowDailyChallenges={app.sharedPrefs.setShowDailyChallenges}
        onSetShowRecentMatches={app.sharedPrefs.setShowRecentMatches}
        onSetLeftHandLayout={app.sharedPrefs.setLeftHandLayout}
        onSetHumorMode={app.sharedPrefs.setHumorMode}
        onSetHumorIntensity={app.sharedPrefs.setHumorIntensity}
        onSetCoachTipsEnabled={app.sharedPrefs.setCoachTipsEnabled}
        onSetReduceMotion={app.sharedPrefs.setReduceMotion}
        onSetSkipRecaps={app.sharedPrefs.setSkipRecaps}
        onSetCardSize={app.sharedPrefs.setCardSize}
        onSetFourColorSuits={app.sharedPrefs.setFourColorSuits}
        onSetPassAndPlay={app.sharedPrefs.setPassAndPlay}
        onSetHumanSeat={app.sharedPrefs.setHumanSeat}
      />
    )
  }

  if (app.activeGame === 'euchre') {
    return withUpdateTip(
      <EuchreTable
        state={app.euchre.state}
        legal={app.euchre.legal}
        feltStyle={app.prefs.feltStyle}
        hapticsEnabled={app.prefs.hapticsEnabled}
        soundEnabled={app.prefs.soundEnabled}
        humorMode={app.prefs.humorMode}
        leftHandLayout={app.prefs.leftHandLayout}
        passAndPlay={app.prefs.passAndPlay}
        humanSeats={app.prefs.humanSeats}
        gameSpeed={app.prefs.gameSpeed}
        coachTipsEnabled={app.prefs.coachTipsEnabled}
        achievementToast={app.achievementToast}
        onAchievementDone={app.dismissAchievementToast}
        onCardClick={app.euchre.onCardClick}
        onUndoPlay={app.euchre.onUndoPlay}
        canUndo={app.euchre.canUndo}
        skipRecaps={app.prefs.skipRecaps}
        onPass={app.euchre.onPass}
        onOrderUp={app.euchre.onOrderUp}
        onNameTrump={app.euchre.onNameTrump}
        onGoAlone={app.euchre.onGoAlone}
        onWithPartner={app.euchre.onWithPartner}
        onAckTrumpCall={app.euchre.onAckTrumpCall}
        onAckLonerChoice={app.euchre.onAckLonerChoice}
        onAckDiscardComplete={app.euchre.onAckDiscardComplete}
        onNextHand={app.euchre.onNextHand}
        onShowMatchResults={app.euchre.onShowMatchResults}
        onNewGame={app.euchre.onNewGame}
        onHome={app.quitToHome}
        onSettings={() => app.openSettings('table')}
        onStartOver={app.startOver}
        onAbandon={app.abandonGame}
      />
    )
  }

  if (app.activeGame === 'spades') {
    return withUpdateTip(
      <SpadesTable
        state={app.spades.state}
        legal={app.spades.legal}
        feltStyle={app.prefs.feltStyle}
        hapticsEnabled={app.prefs.hapticsEnabled}
        soundEnabled={app.prefs.soundEnabled}
        humorMode={app.prefs.humorMode}
        leftHandLayout={app.prefs.leftHandLayout}
        passAndPlay={app.prefs.passAndPlay}
        humanSeats={app.prefs.humanSeats}
        gameSpeed={app.prefs.gameSpeed}
        coachTipsEnabled={app.prefs.coachTipsEnabled}
        onCardClick={app.spades.onCardClick}
        onUndoPlay={app.spades.onUndoPlay}
        canUndo={app.spades.canUndo}
        skipRecaps={app.prefs.skipRecaps}
        onSubmitBid={app.spades.onSubmitBid}
        onNextHand={app.spades.onNextHand}
        onShowMatchResults={app.spades.onShowMatchResults}
        onNewGame={app.spades.onNewGame}
        onHome={app.quitToHome}
        onSettings={() => app.openSettings('table')}
        onStartOver={app.startOver}
        onAbandon={app.abandonGame}
        onReleaseBidRecap={app.spades.releaseBidRecapHold}
        achievementToast={app.achievementToast}
        onAchievementDone={app.dismissAchievementToast}
      />
    )
  }

  return withUpdateTip(
    <Table
      state={app.hearts.state}
      legal={app.hearts.legal}
      autoFinishHand={app.prefs.autoFinishHand}
      feltStyle={app.prefs.feltStyle}
      hapticsEnabled={app.prefs.hapticsEnabled}
      soundEnabled={app.prefs.soundEnabled}
      humorMode={app.prefs.humorMode}
      leftHandLayout={app.prefs.leftHandLayout}
      passAndPlay={app.prefs.passAndPlay}
      humanSeats={app.prefs.humanSeats}
      gameSpeed={app.prefs.gameSpeed}
      coachTipsEnabled={app.prefs.coachTipsEnabled}
      onCardClick={app.hearts.onCardClick}
      onUndoPlay={app.hearts.onUndoPlay}
      canUndo={app.hearts.canUndo}
      skipRecaps={app.prefs.skipRecaps}
      onConfirmPass={app.hearts.onConfirmPass}
      onAcceptReceived={app.hearts.onAcceptReceived}
      onAckPassComplete={app.hearts.onAckPassComplete}
      onNextHand={app.hearts.onNextHand}
      onShowMatchResults={app.hearts.onShowMatchResults}
      onNewGame={app.hearts.onNewGame}
      onHome={app.quitToHome}
      onSettings={() => app.openSettings('table')}
      onStartOver={app.startOver}
      onAbandon={app.abandonGame}
      achievementToast={app.achievementToast}
      onAchievementDone={app.dismissAchievementToast}
    />
  )
}