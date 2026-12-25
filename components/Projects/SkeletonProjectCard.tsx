const SkeletonProjectCard = () => {
  return (
    <div className="project relative rounded-lg bg-gray-200 p-5 dark:bg-stone-950">
      {/* Title skeleton */}
      <div className="h-6 w-3/4 rounded-md bg-gray-300 dark:bg-stone-800"></div>

      {/* Tags skeleton */}
      <div className="mt-2 flex gap-2">
        <div className="h-4 w-16 rounded-sm bg-gray-300 dark:bg-stone-800"></div>
        <div className="h-4 w-20 rounded-sm bg-gray-300 dark:bg-stone-800"></div>
        <div className="h-4 w-14 rounded-sm bg-gray-300 dark:bg-stone-800"></div>
      </div>

      {/* Action buttons skeleton */}
      <div className="absolute top-5 right-5 flex gap-2">
        <div className="h-4 w-4 rounded-full bg-gray-300 dark:bg-stone-800"></div>
        <div className="h-4 w-4 rounded-full bg-gray-300 dark:bg-stone-800"></div>
      </div>
    </div>
  );
};

export default SkeletonProjectCard;
