# Research Paper List

## General Animation Notes

- **Interpolation** (The transition mechanism): Generates the in-between frames or values from a start state to an end state. Without interpolation, changes happen as abrupt jumps from keyframe to keyframe (or "hold" states).
- **Easing** (The timing and acceleration): Controls how speed changes along that transition—such as starting slow and speeding up (ease-in), starting fast and slowing down (ease-out), or moving at a constant speed (linear).

## Scene -> UI, UI -> Scene

- scene to UI happens in one sync function called from render()
- UI to scene happens in the event handler, which changes the data and then calls render(). Because the UI always redraws from the scene, the two can never drift out of sync.

## Classical Animation & Vector Tweening:

- Richard Williams' The Animator's Survival Kit and Disney's 12 principles of animation (squash and stretch, slow in/slow out, arcs): easing equations are the standard reference for motion curves
- Igarashi et al.'s "As-Rigid-As-Possible Shape Manipulation" (2005)
- Sýkora et al.'s ARAP image registration for hand-drawn cartoons (2009)
- Whited et al.'s "BetweenIT" (2010): covers stroke-based inbetweening

## Open-Source Classical 2D Animation Tools:

See how real software structures timelines, layers, and onion-skinning

- OpenToonz
- Pencil2D

## General video frame interpolation

- Super SloMo (2018)
- DAIN (2019)
- RIFE (ECCV 2022): uses a privileged distillation scheme to directly approximate intermediate flows for real-time frame interpolation, and pretrained weights are easy to drop into a project.
- Google's FILM (ECCV 2022)

## Animation & Line-Art Specific Work

- Siyao et al., "Deep Animation Video Interpolation in the Wild" (AnimeInterp, CVPR 2021), which introduced the ATD-12K dataset.
- Chen & Zwicker, "Improving the Perceptual Quality of 2D Animation Interpolation" (ECCV 2022). It improves perceptual quality by embedding an optical-flow based line aggregator. [arxiv](https://arxiv.org/html/2309.16643v1)
- Siyao et al., "Deep Geometrized Cartoon Line Inbetweening" (AnimeInbet, ICCV 2023). Its intro explains why your project gets hard at the anime end: line drawings contain only around 3% black pixels, so one pixel can have many similar matching candidates, leading to inaccurate motion prediction, and the warping and blending used in frame interpolation can blur the salient boundaries between the line and the background. Data and code are available at github.com/lisiyao21/AnimeInbet. [thecvf](https://openaccess.thecvf.com/content/ICCV2023/papers/Siyao_Deep_Geometrized_Cartoon_Line_Inbetweening_ICCV_2023_paper.pdf)
- Zhu et al., "Thin-Plate Spline-based Interpolation for Animation Line Inbetweening" (AAAI 2025). It's useful for its discussion of evaluation, since Chamfer Distance is commonly adopted for evaluating inbetweening performance and the authors propose a refined metric. [aaai](https://ojs.aaai.org/index.php/AAAI/article/view/33195) [arxiv](https://arxiv.org/html/2408.09131v1)
- The diffusion-model wave: ToonCrafter (2024), ToonComposer (2025), AniDoc (CVPR 2025), and AniDepth, a SIGGRAPH 2025 talk that converts anime illustration into depth maps to bridge the domain gap between anime and the natural images that video diffusion models are trained on. A SIGGRAPH 2026 talk from Kyoto University also targets a practical gap: video generation models handle out-of-plane motion with their motion prior, but their output doesn't align with the technical standards of existing anime production workflows. That production-workflow angle is a nice framing for a tool-focused project. [siggraph](https://history.siggraph.org/?p=227380) [kyoto-u](https://www.image.media.kyoto-u.ac.jp/en/publication/conf-intl/202607-siggraph_talk/)


## Main Papers to Look Into

- [ ] ## RIFE: general video interpolations, good for understanding how deep neural networks estimate for video frame interpolation in a general sense but stated in later papers that this method is not completely inheritable to animation interpolation [github](https://github.com/nihui/rife-ncnn-vulkan)
- [ ] ## AnimeInterp: Siyao et al., "Deep Animation Video Interpolation in the Wild" (CVPR 2021): this paper turned animation interpolation into its own field, separate from general video interpolation. [github](https://github.com/lisiyao21/AnimeInterp/) [pdf](https://openaccess.thecvf.com/content/CVPR2021/papers/Siyao_Deep_Animation_Video_Interpolation_in_the_Wild_CVPR_2021_paper.pdf)
- [ ] ## AnimeInbet: Siyao et al., "Deep Geometrized Cartoon Line Inbetweening" (ICCV 2023): shift from colored frames to line art, closest paper to project. idea is to stop treating line drawings as pixels and turning them into vector graphs with vertices and strokes. [pdf](https://openaccess.thecvf.com/content/ICCV2023/papers/Siyao_Deep_Geometrized_Cartoon_Line_Inbetweening_ICCV_2023_paper.pdf)


