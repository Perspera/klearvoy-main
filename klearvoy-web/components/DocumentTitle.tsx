'use client';

import { useEffect } from 'react';

/** 把服务端算好的标题写进 document.title。404 不走各页的 generateMetadata 时靠它跟上语言。 */
export default function DocumentTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
}
