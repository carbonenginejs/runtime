// Not in Carbon or Frontier: the view depth the skin scattering filters read from the depth map, Tr2SSSSS's blur
// (sssssblur.fx) and the main view's second option's (../../../../../../postprocess/skinscatter.fx). The formula is
// Frontier's blur stage's, as reconstructed in sssssblur.fx.
//
// The including effect declares PerFramePS first.

#ifndef SSSSS_DEPTH_FXH
#define SSSSS_DEPTH_FXH

// The view depth of a depth-map value: the depth mapped from 0..1 to -1..1, and the near and far planes taken from
// the projection (ProjectionData.x / ProjectionData.y and ProjectionData.x / ( ProjectionData.y + 1 )).
float GetSSSSSViewDepth( float depth )
{
    float ndcDepth = depth * 2.0 - 1.0;
    float zNear = PerFramePS.ProjectionData.x / PerFramePS.ProjectionData.y;
    float zFar = PerFramePS.ProjectionData.x / ( PerFramePS.ProjectionData.y + 1.0 );
    return 2.0 * zFar * zNear / ( ( zNear + zFar ) - ndcDepth * ( zFar - zNear ) );
}

#endif // SSSSS_DEPTH_FXH
