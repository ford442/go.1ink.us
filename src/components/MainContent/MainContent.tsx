import { lazy, Suspense, useMemo, useState } from 'react';
import ConstellationOverlay from '../../effects/ConstellationOverlay';
import { useBrowserContext, useBrowserActions } from '../../app/context/BrowserContext';
import { useSettingsContext } from '../../app/context/SettingsContext';
import { useOverlayModalContext } from '../../app/context/OverlayModalContext';
import { useOverlayContextMenuContext } from '../../app/context/OverlayContextMenuContext';
import { useOverlayChromeContext } from '../../app/context/OverlayChromeContext';
import { useEffectsContext } from '../../app/context/EffectsContext';
import { BrandImage } from '../ProjectImage';
import { getProjectDeployedAt } from '../../lib/projectConnectivity';
import ViewToolbar from './ViewToolbar';
import ProjectGridView from './ProjectGridView';
import FeaturedSection from './FeaturedSection';
import RecentlyUpdatedSection from './RecentlyUpdatedSection';
import Pagination from './Pagination';
import useGridPerspective from './useGridPerspective';

const SystemMap = lazy(() => import('../SystemMap'));
const SystemConstellation = lazy(() => import('../SystemConstellation'));
// Only rendered when a search/filter matches nothing, so it doesn't need to
// sit on the critical path (it was ~2.7 KB gzip of the entry chunk).
const EmptyState = lazy(() => import('./EmptyState'));

export default function MainContent() {
  const { filteredProjects, activeFilters, searchQuery, sortOption, hoveredTag, paginatedProjects, focusedCardIndex, favorites, activeFiltersSet, draggedFavoriteId, dragOverFavoriteId, totalPages, currentPage, suggestedTags } = useBrowserContext();
  const { setSearchQuery, setActiveFilters, setCurrentPage, toggleFilter, setFocusedCardIndex, toggleFavorite, handleCopyLink, handleTagClick, handleDragStart, handleDragOver, handleDragEnd, handleDrop, setHoveredTag, handlePageChange } = useBrowserActions();
  const { displayMode, isGlitching, handleDisplayModeChange } = useSettingsContext();
  const { selectedProject, handleProjectSelect } = useOverlayModalContext();
  const { handleContextMenu } = useOverlayContextMenuContext();
  const { isDataMode, isWarping } = useOverlayChromeContext();
  const { flags, effectiveMode, performanceMode } = useEffectsContext();
  const showWarpFx = flags.warpTransition && isWarping;

  // Memoize search regex for card highlights
  const regex = useMemo(() => {
    if (!searchQuery) return null;
    const escapedQuery = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(${escapedQuery})`, 'gi');
  }, [searchQuery]);

  // Featured and Recently Updated subsets (respecting active filters/search)
  // Ordered by the curated `rank` rather than by the active sort, so the
  // featured shelf stays stable while the user re-sorts the grid below it.
  // (`filteredProjects` is unsorted — sorting happens downstream of it.)
  const featuredProjects = useMemo(
    () => filteredProjects
      .filter((project) => project.featured)
      .sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) || a.id - b.id),
    [filteredProjects]
  );

  const recentProjects = useMemo(
    () => filteredProjects.filter((project) => Boolean(project.changelog) || getProjectDeployedAt(project) !== null),
    [filteredProjects]
  );

  // In dense / compact mode, avoid enabling card3d grid perspective or constellation overlay
  // unless the user is explicitly in Full (or has opted into those flags via random mode).
  const isDenseLayout = displayMode === 'dense';
  const allowDenseHeavyFx = effectiveMode === 'full' || performanceMode === 'random';
  const enableGridPerspective = flags.card3d && (!isDenseLayout || allowDenseHeavyFx);

  // 🌌 CURATOR FEATURE: Global Holographic Command Table Perspective
  const gridRef = useGridPerspective(enableGridPerspective);
  const [hoveredProjectId, setHoveredProjectId] = useState<number | null>(null);
  const isMapMode = displayMode === 'map' || displayMode === 'constellation';
  const enableConstellationOverlay = !isMapMode && flags.constellation3d && (!isDenseLayout || allowDenseHeavyFx);

  return (
    <div className="flex-1 w-full min-w-0 flex flex-col">
      {/* MAIN GRID */}
      <main id="main-content" tabIndex={-1} className="w-full min-w-0 relative z-0 focus:outline-none">
        {/* ARIA Live Region for Screen Readers */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          Showing {filteredProjects.length} projects. Active filters: {activeFilters.length === 0 ? 'All' : activeFilters.join(', ')}.
        </div>

        <ViewToolbar
          activeFilters={activeFilters}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          setActiveFilters={setActiveFilters}
          setCurrentPage={setCurrentPage}
          toggleFilter={toggleFilter}
          displayMode={displayMode}
          handleDisplayModeChange={handleDisplayModeChange}
        />

        {filteredProjects.length > 0 ? (
          <>
            <div className="relative">
              {/* Tactical Tag Constellation Overlay */}
              {enableConstellationOverlay && (
                <ConstellationOverlay
                  hoveredTag={hoveredTag}
                  visibleProjects={paginatedProjects}
                  displayMode={displayMode}
                />
              )}
              {displayMode === 'map' ? (
                <Suspense fallback={
                  <div className="flex items-center justify-center min-h-[400px] rounded-xl border border-accent-500/20 tinted-glass">
                    <span className="font-mono text-accent-400 text-sm tracking-widest uppercase animate-pulse">Loading neural map...</span>
                  </div>
                }>
                  <SystemMap />
                </Suspense>
              ) : displayMode === 'constellation' ? (
                <Suspense fallback={
                  <div className="flex items-center justify-center min-h-[480px] rounded-xl border border-accent-500/20 tinted-glass">
                    <span className="font-mono text-accent-400 text-sm tracking-widest uppercase animate-pulse">Loading constellation...</span>
                  </div>
                }>
                  <SystemConstellation />
                </Suspense>
              ) : (
                <>
                  {displayMode === 'dense' && (
                    <>
                      <FeaturedSection
                        featuredProjects={featuredProjects}
                        searchQuery={searchQuery}
                        regex={regex}
                        activeFilters={activeFilters}
                        onTagClick={handleTagClick}
                        onHoverTag={setHoveredTag}
                        onProjectClick={handleProjectSelect}
                        favorites={favorites}
                        toggleFavorite={toggleFavorite}
                        onCopyLink={handleCopyLink}
                        hoveredProjectId={hoveredProjectId}
                        setHoveredProjectId={setHoveredProjectId}
                      />

                      <RecentlyUpdatedSection
                        recentProjects={recentProjects}
                        onProjectClick={handleProjectSelect}
                      />

                      {(featuredProjects.length > 0 || recentProjects.length > 0) && (
                        <div className="flex items-center justify-between mb-3.5 border-b border-white/10 pb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-gray-400 text-xs font-mono">■</span>
                            <h2 className="text-xs font-mono font-bold tracking-widest text-gray-300 uppercase">
                              ALL_PROTOCOLS
                            </h2>
                            <span className="text-[10px] font-mono text-gray-500">[{filteredProjects.length}]</span>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  <ProjectGridView
                    gridRef={gridRef}
                    displayMode={displayMode}
                    isGlitching={isGlitching}
                    showWarpFx={showWarpFx}
                    paginatedProjects={paginatedProjects}
                    focusedCardIndex={focusedCardIndex}
                    setFocusedCardIndex={setFocusedCardIndex}
                    hoveredProjectId={hoveredProjectId}
                    setHoveredProjectId={setHoveredProjectId}
                    handleTagClick={handleTagClick}
                    activeFilters={activeFilters}
                    searchQuery={searchQuery}
                    handleProjectSelect={handleProjectSelect}
                    selectedProject={selectedProject}
                    favorites={favorites}
                    toggleFavorite={toggleFavorite}
                    handleContextMenu={handleContextMenu}
                    handleCopyLink={handleCopyLink}
                    isDataMode={isDataMode}
                    sortOption={sortOption}
                    activeFiltersSet={activeFiltersSet}
                    draggedFavoriteId={draggedFavoriteId}
                    dragOverFavoriteId={dragOverFavoriteId}
                    handleDragStart={handleDragStart}
                    handleDragOver={handleDragOver}
                    handleDragEnd={handleDragEnd}
                    handleDrop={handleDrop}
                    setHoveredTag={setHoveredTag}
                  />
                </>
              )}
            </div>

            {!isMapMode && (
              <Pagination totalPages={totalPages} currentPage={currentPage} handlePageChange={handlePageChange} />
            )}
          </>
        ) : (
          <Suspense fallback={null}>
            <EmptyState
              searchQuery={searchQuery}
              activeFilters={activeFilters}
              suggestedTags={suggestedTags}
              setSearchQuery={setSearchQuery}
              toggleFilter={toggleFilter}
              setActiveFilters={setActiveFilters}
              setCurrentPage={setCurrentPage}
            />
          </Suspense>
        )}
      </main>

      <footer className="mt-24 mb-8 flex flex-col justify-center items-center gap-4">
        <BrandImage
          brand="go1inkus"
          alt="go1ink.us"
          loading="lazy"
          className="h-16 md:h-20 lg:h-24 w-auto opacity-60 hover:opacity-100 transition-all duration-300 hover:scale-105"
          pictureClassName="block"
        />
      </footer>
    </div>
  );
}
