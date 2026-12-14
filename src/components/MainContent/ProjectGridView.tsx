import Card from '../Card';
import useCardMotion from '../../hooks/useCardMotion';
import type { Dispatch, DragEvent, KeyboardEvent, MouseEvent, RefObject, SetStateAction } from 'react';
import type { DisplayMode, EnhancedProject, Project, SortOption } from '../../types';

interface ProjectGridViewProps {
  gridRef: RefObject<HTMLDivElement | null>;
  displayMode: DisplayMode;
  isGlitching: boolean;
  showWarpFx: boolean;
  paginatedProjects: EnhancedProject[];
  focusedCardIndex: number;
  setFocusedCardIndex: Dispatch<SetStateAction<number>>;
  hoveredProjectId: number | null;
  setHoveredProjectId: Dispatch<SetStateAction<number | null>>;
  handleTagClick: (tag: string) => void;
  activeFilters: string[];
  searchQuery: string;
  handleProjectSelect: (project: Project) => void;
  selectedProject: Project | null;
  favorites: number[];
  toggleFavorite: (project: Project) => void;
  handleContextMenu: (event: MouseEvent, project: Project) => void;
  handleCopyLink: (project: Project) => void;
  isDataMode: boolean;
  sortOption: SortOption;
  activeFiltersSet: Set<string>;
  draggedFavoriteId: number | null;
  dragOverFavoriteId: number | null;
  handleDragStart: (event: DragEvent, projectId: number) => void;
  handleDragOver: (event: DragEvent, projectId: number) => void;
  handleDragEnd: () => void;
  handleDrop: (event: DragEvent, projectId: number) => void;
  setHoveredTag: Dispatch<SetStateAction<string | null>>;
}

export default function ProjectGridView({
  gridRef,
  displayMode,
  isGlitching,
  showWarpFx,
  paginatedProjects,
  focusedCardIndex,
  setFocusedCardIndex,
  hoveredProjectId,
  setHoveredProjectId,
  handleTagClick,
  activeFilters,
  searchQuery,
  handleProjectSelect,
  selectedProject,
  favorites,
  toggleFavorite,
  handleContextMenu,
  handleCopyLink,
  isDataMode,
  sortOption,
  activeFiltersSet,
  draggedFavoriteId,
  dragOverFavoriteId,
  handleDragStart,
  handleDragOver,
  handleDragEnd,
  handleDrop,
  setHoveredTag,
}: ProjectGridViewProps) {
  const motion = useCardMotion();
  // Hover scale on the wrapper moves the click target, so only with card motion.
  const wrapperMotionClass = displayMode === 'dense'
    ? 'transition-transform duration-200'
    : motion
    ? 'hover:scale-[1.02] transition-all duration-700 ease-[cubic-bezier(0.19,1,0.22,1)]'
    : '';
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let nextIndex = focusedCardIndex;
    if (e.key === 'ArrowRight') {
      nextIndex = Math.min(paginatedProjects.length - 1, focusedCardIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      nextIndex = Math.max(0, focusedCardIndex - 1);
    } else if (e.key === 'ArrowDown') {
      nextIndex = Math.min(paginatedProjects.length - 1, focusedCardIndex + 1);
    } else if (e.key === 'ArrowUp') {
      nextIndex = Math.max(0, focusedCardIndex - 1);
    } else {
      return; // let other keys pass
    }

    if (nextIndex !== focusedCardIndex) {
      e.preventDefault();
      setFocusedCardIndex(nextIndex);
      setTimeout(() => {
        // Scope focus to the current container to avoid finding other focusable elements elsewhere
        const cards = e.currentTarget.querySelectorAll<HTMLElement>('.card-focusable');
        const card = cards[nextIndex];
        if (card) {
          card.focus();
          card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }, 0);
    }
  };

  return (
    <div
      id="project-grid"
      ref={gridRef}
      className={`transition-all duration-300 ease-out relative z-10 will-change-transform ${isGlitching ? 'animate-layout-glitch' : ''} ${
        displayMode === 'dense'
          ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,13.5rem),1fr))] auto-rows-fr gap-3.5 md:gap-4.5 opacity-100'
          : displayMode === 'grid'
          ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] auto-rows-fr gap-6 md:gap-8 opacity-100'
          : displayMode === 'list'
          ? 'flex flex-col gap-3 opacity-100'
          : 'grid grid-cols-1 gap-6 md:gap-8 opacity-100'
      } ${showWarpFx ? 'opacity-20 scale-[1.05] blur-[8px] grayscale' : 'opacity-100'}`}
      style={{
        transform: displayMode === 'dense' ? 'none' : 'perspective(2000px) rotateX(0deg) rotateY(0deg)',
        transformStyle: displayMode === 'dense' ? 'flat' : 'preserve-3d',
      }}
      onKeyDown={onKeyDown}
    >
      {paginatedProjects.map((project, index) => (
        <div
          key={project.id}
          className={`animate-card-enter ${wrapperMotionClass} ${displayMode === 'grid' || displayMode === 'dense' ? 'h-full [&>*]:h-full' : ''} ${
            // Skip layout/paint for rows below the fold. Restricted to the two
            // linear layouts — `grid` uses a 3D preserve-3d context where
            // content-visibility would flatten the card.
            displayMode === 'dense' || displayMode === 'list' ? 'card-offscreen-skip' : ''
          } ${
            // Sibling blur/dim is card motion: it blurs the very card you are
            // moving toward, so it is opt-in (never under reduced motion).
            motion && hoveredProjectId && hoveredProjectId !== project.id && displayMode !== 'dense'
              ? 'blur-[4px] opacity-40 scale-[0.98] grayscale-[30%]'
              : ''
          }`}
          style={{ animationDelay: `${Math.min(index, 20) * 0.03}s` }}
        >
          <Card
            project={project}
            onCardHover={setHoveredProjectId}
            index={index}
            onTagClick={handleTagClick}
            highlightedTags={activeFilters}
            searchQuery={searchQuery}
            onProjectClick={() => handleProjectSelect(project)}
            isSelected={selectedProject?.id === project.id}
            isFavorite={favorites.includes(project.id)}
            onToggleFavorite={() => toggleFavorite(project)}
            onContextMenu={(e) => handleContextMenu(e, project)}
            onCopyLink={handleCopyLink}
            layout={displayMode}
            isDataMode={isDataMode}

            // Drag and drop props (only active when sorting favorites)
            draggable={sortOption === 'Featured' && activeFiltersSet.has('Favorites')}
            onDragStart={(e) => handleDragStart(e, project.id)}
            onDragOver={(e) => handleDragOver(e, project.id)}
            onDragEnd={handleDragEnd}
            onDrop={(e) => handleDrop(e, project.id)}
            isDragged={draggedFavoriteId === project.id}
            isDragOver={dragOverFavoriteId === project.id}
            tabIndex={index === focusedCardIndex ? 0 : -1}
            onFocus={() => setFocusedCardIndex(index)}
            onHoverTag={setHoveredTag}
          />
        </div>
      ))}
    </div>
  );
}
